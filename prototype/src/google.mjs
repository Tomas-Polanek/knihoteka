// Klient Google Books API – ověřovací prototyp metadatové vrstvy „Knihotéky“.
// Doplňkový zdroj především pro obálky (imageLinks) a anotace; vyžaduje API klíč.
// Klíč se NIKDY nesmí objevit v cache klíčích ani v textu chybových hlášek.
import { toIsbn13 } from './isbn.mjs';
import { cacheSet, createRateLimiter, DEFAULT_UA } from './openlibrary.mjs';

export const GOOGLE_BOOKS_BASE = 'https://www.googleapis.com/books/v1';

export class GoogleBooksError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'GoogleBooksError';
    this.status = status;
  }
}

export function redactApiKey(text, apiKey) {
  let out = String(text ?? '');
  if (apiKey) {
    out = out.split(apiKey).join('REDACTED');
    const encoded = encodeURIComponent(apiKey);
    if (encoded && encoded !== apiKey) {
      out = out.split(encoded).join('REDACTED');
    }
  }
  return out.replace(/([?&]key=)[^&\s"']+/gi, '$1REDACTED');
}

export function createGoogleBooksClient({
  apiKey,
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_UA,
  perSecond = 5,
  cacheTtlMs = 30 * 60 * 1000,
  timeoutMs = 15000,
  now = () => Date.now(),
  sleep,
} = {}) {
  const limit = createRateLimiter(perSecond, { now, sleep });
  const cache = new Map();
  const stats = { network: 0, cacheHits: 0 };

  async function getJson(pathWithoutKey) {
    const hit = cache.get(pathWithoutKey);
    if (hit && hit.expires > now()) {
      stats.cacheHits++;
      return hit.value;
    }
    if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
      throw new GoogleBooksError('Chybí API klíč Google Books', 401);
    }
    await limit();
    stats.network++;
    const sep = pathWithoutKey.includes('?') ? '&' : '?';
    const fullUrl = `${GOOGLE_BOOKS_BASE}${pathWithoutKey}${sep}key=${encodeURIComponent(apiKey)}`;
    const safePath = redactApiKey(pathWithoutKey, apiKey);
    let res;
    let value;
    try {
      res = await fetchImpl(fullUrl, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) {
        cacheSet(cache, pathWithoutKey, { value: null, expires: now() + cacheTtlMs });
        return null;
      }
      if (!res.ok) {
        throw new GoogleBooksError(`Google Books vrátilo HTTP ${res.status} pro ${safePath}`, res.status);
      }
      value = await res.json();
    } catch (err) {
      if (err instanceof GoogleBooksError) throw err;
      throw new GoogleBooksError(
        `Google Books požadavek selhal (${redactApiKey(err?.message || 'síťová chyba', apiKey)}): ${safePath}`,
        502,
      );
    }
    cacheSet(cache, pathWithoutKey, { value, expires: now() + cacheTtlMs });
    return value;
  }

  /** Vyhledá knihu podle ISBN. Preferuje přesnou shodu v ISBN_13/ISBN_10; akceptuje i záznam bez ISBN (jen OTHER), pokud neobsahuje cizí ISBN. */
  async function lookupIsbn(raw) {
    const isbn13 = toIsbn13(raw);
    if (!isbn13) throw new RangeError(`Neplatné ISBN: ${raw}`);
    const data = await getJson(`/volumes?q=isbn:${isbn13}&maxResults=5`);
    const items = data && data.totalItems > 0 && Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) return null;

    const normalized = items.map(normalizeGoogleVolume);
    const exactMatch = normalized.find((vol) => vol.isbns.includes(isbn13));
    if (exactMatch) return exactMatch;

    // Např. Saturnin (9788024606835) vrací položku jen s OTHER (STANFORD:...), bez ISBN_13/10.
    const withoutConflictingIsbn = normalized.find((vol) => vol.isbns.length === 0);
    return withoutConflictingIsbn ?? null;
  }

  /** Fulltextové hledání knih přes Google Books API. */
  async function search(query, { limit: max = 5, lang = 'cs' } = {}) {
    const q = String(query ?? '').trim();
    if (!q) return [];
    const langPart = lang ? `&langRestrict=${encodeURIComponent(lang)}` : '';
    const data = await getJson(`/volumes?q=${encodeURIComponent(q)}${langPart}&maxResults=${max}`);
    const items = (data && Array.isArray(data.items) && data.items) || [];
    return items.map(normalizeGoogleVolume);
  }

  return { lookupIsbn, search, stats, _cache: cache };
}

function parseYear(publishedDate) {
  const m = typeof publishedDate === 'string' && publishedDate.match(/\b(1[5-9]\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

function toHttpsUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  return url.trim().replace(/^http:\/\//i, 'https://');
}

function extractValidIsbns(industryIdentifiers) {
  if (!Array.isArray(industryIdentifiers)) return [];
  const ordered = [
    ...industryIdentifiers.filter((i) => i?.type === 'ISBN_13'),
    ...industryIdentifiers.filter((i) => i?.type === 'ISBN_10'),
  ];
  return [...new Set(ordered.map((i) => toIsbn13(i?.identifier)).filter(Boolean))];
}

export function normalizeGoogleVolume(item) {
  const v = (item && item.volumeInfo) || {};
  const isbns = extractValidIsbns(v.industryIdentifiers);
  const rawCover = v.imageLinks?.thumbnail?.trim() || v.imageLinks?.smallThumbnail?.trim() || null;

  return {
    source: 'google',
    id: item?.id || null,
    isbn13: isbns[0] ?? null,
    isbns,
    title: v.subtitle ? `${v.title}: ${v.subtitle}` : (v.title || ''),
    authors: Array.isArray(v.authors) ? v.authors.filter(Boolean) : [],
    publishers: typeof v.publisher === 'string' && v.publisher.trim() ? [v.publisher.trim()] : [],
    publishYear: parseYear(v.publishedDate),
    pages: Number.isInteger(v.pageCount) && v.pageCount > 0 ? v.pageCount : null,
    languages: typeof v.language === 'string' && v.language.trim() ? [v.language.trim()] : [],
    subjects: Array.isArray(v.categories) ? v.categories.filter(Boolean) : [],
    description: typeof v.description === 'string' && v.description.trim() ? v.description.trim() : null,
    coverUrl: toHttpsUrl(rawCover),
    url: v.canonicalVolumeLink || v.infoLink || null,
  };
}
