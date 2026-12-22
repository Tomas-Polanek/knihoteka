// Klient Open Library – ověřovací prototyp metadatové vrstvy „Knihotéky“.
// Obdoba TMDB proxy z projektu filmoteka (src/app/api/tmdb/[...path]/route.ts):
//  - identifikující User-Agent (OL zvyšuje limit identifikovaným klientům),
//  - omezení rychlosti (max. N požadavků/s, výchozí 3),
//  - in-memory cache s TTL (filmoteka používá 30 min),
//  - normalizace odpovědí na vlastní model Work (dílo) / Edition (vydání).
import { toIsbn13 } from './isbn.mjs';

export const OL_BASE = 'https://openlibrary.org';
export const COVERS_BASE = 'https://covers.openlibrary.org';
export const DEFAULT_UA = 'Knihoteka/0.1 (+https://github.com/Tomas-Polanek/knihoteka)';

/** Jednoduchý limiter: zaručí minimální rozestup mezi starty požadavků. */
export function createRateLimiter(perSecond, { now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const gap = 1000 / perSecond;
  let next = 0;
  return async function wait() {
    const t = now();
    const start = Math.max(t, next);
    next = start + gap;
    if (start > t) await sleep(start - t);
  };
}

/** Uloží záznam do cache a nad limit zahodí nejstarší. */
export function cacheSet(cache, key, entry, maxEntries = 200) {
  cache.delete(key); // obnovený záznam patří na konec fronty
  cache.set(key, entry);
  if (cache.size > maxEntries) cache.delete(cache.keys().next().value);
}

export function createOpenLibraryClient({
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_UA,
  perSecond = 3,
  cacheTtlMs = 30 * 60 * 1000,
  timeoutMs = 15000,
  now = () => Date.now(),
  sleep,
} = {}) {
  const limit = createRateLimiter(perSecond, { now, sleep });
  const cache = new Map();
  const stats = { network: 0, cacheHits: 0 };

  async function getJson(path) {
    const hit = cache.get(path);
    if (hit && hit.expires > now()) {
      stats.cacheHits++;
      return hit.value;
    }
    await limit();
    stats.network++;
    const res = await fetchImpl(OL_BASE + path, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs), // OL občas odpovídá i desítky sekund
    });
    if (res.status === 404) {
      cacheSet(cache, path, { value: null, expires: now() + cacheTtlMs });
      return null;
    }
    if (!res.ok) throw new OpenLibraryError(`Open Library vrátila HTTP ${res.status} pro ${path}`, res.status);
    const value = await res.json();
    cacheSet(cache, path, { value, expires: now() + cacheTtlMs });
    return value;
  }

  /** Vyhledá vydání podle ISBN. Vrací normalizovaný objekt, nebo null (= nutné ruční zadání). */
  async function lookupIsbn(raw) {
    const isbn13 = toIsbn13(raw);
    if (!isbn13) throw new RangeError(`Neplatné ISBN: ${raw}`);
    const data = await getJson(`/api/books?bibkeys=ISBN:${isbn13}&format=json&jscmd=data`);
    const rec = data && data[`ISBN:${isbn13}`];
    if (!rec) return null;
    // jscmd=data neobsahuje klíč díla (Work) – doplníme z /isbn (záznam vydání).
    const edition = await getJson(`/isbn/${isbn13}.json`);
    return normalizeEdition(rec, edition, isbn13);
  }

  /** Fulltextové hledání díla podle názvu/autora; české vydání upřednostní. */
  async function search(query, { limit: max = 10, lang = 'cze' } = {}) {
    const fields = 'key,title,author_name,first_publish_year,cover_i,edition_count,language,isbn';
    const q = encodeURIComponent(query.trim());
    const data = await getJson(`/search.json?q=${q}&fields=${fields}&limit=${max}`);
    const docs = (data && data.docs) || [];
    return docs
      .map((d) => normalizeSearchDoc(d, lang))
      .sort((a, b) => Number(b.hasPreferredLanguage) - Number(a.hasPreferredLanguage));
  }

  return { lookupIsbn, search, stats, _cache: cache };
}

export class OpenLibraryError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'OpenLibraryError';
    this.status = status;
  }
}

export function coverUrl(coverId, size = 'M') {
  return coverId ? `${COVERS_BASE}/b/id/${coverId}-${size}.jpg` : null;
}

function parseYear(s) {
  const m = typeof s === 'string' && s.match(/\b(1[5-9]\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

function langCodes(edition) {
  return ((edition && edition.languages) || []).map((l) => String(l.key || '').replace('/languages/', '')).filter(Boolean);
}

export function normalizeEdition(rec, edition, isbn13) {
  const editionKey = (rec.key || '').replace('/books/', '') || null;
  // Ověřeno živě: pro některá ISBN vrací /api/books a /isbn RŮZNÉ záznamy (chyby v datech OL).
  // Klíč díla a obálku z /isbn proto přebíráme jen tehdy, když jde o totéž vydání.
  const sameEdition = !!edition && edition.key === rec.key;
  const ed = sameEdition ? edition : null;
  const coverId = (ed && ed.covers && ed.covers.find((c) => c > 0)) || null;
  return {
    source: 'openlibrary',
    isbn13,
    editionKey,
    workKey: (ed && ed.works && ed.works[0] && ed.works[0].key.replace('/works/', '')) || null,
    title: rec.subtitle ? `${rec.title}: ${rec.subtitle}` : rec.title,
    authors: (rec.authors || []).map((a) => a.name),
    byStatement: rec.by_statement || null, // u překladů obsahuje překladatele
    publishers: (rec.publishers || []).map((p) => p.name),
    publishYear: parseYear(rec.publish_date),
    pages: rec.number_of_pages || null,
    languages: langCodes(ed),
    coverUrl: coverId ? coverUrl(coverId) : rec.cover ? rec.cover.medium : null,
    url: rec.url || null,
    inconsistent: !!edition && !sameEdition, // UI má nabídnout kontrolu/ruční opravu
  };
}

export function normalizeSearchDoc(d, lang) {
  return {
    source: 'openlibrary',
    workKey: (d.key || '').replace('/works/', ''),
    title: d.title,
    authors: d.author_name || [],
    firstPublishYear: d.first_publish_year || null,
    editionCount: d.edition_count || 0,
    languages: d.language || [],
    hasPreferredLanguage: (d.language || []).includes(lang),
    isbn13: [...new Set((d.isbn || []).map(toIsbn13).filter(Boolean))],
    coverUrl: coverUrl(d.cover_i),
  };
}
