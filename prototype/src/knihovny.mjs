// Klient Knihovny.cz REST API (Centrální portál knihoven / NK ČR) – ověřovací prototyp „Knihotéky“.
// Primární zdroj pro česká bibliografická metadata (ISBN, žánry/témata, anotace, počet stran, ČNB).
// API nevyžaduje klíč ani registraci, ale nevrací obálky (ověřeno ve Swaggeru i živých záznamech).
import { toIsbn13 } from './isbn.mjs';
import { cacheSet, createRateLimiter, DEFAULT_UA } from './openlibrary.mjs';

export const KNIHOVNY_BASE = 'https://www.knihovny.cz';
export const KNIHOVNY_FIELDS = [
  'id',
  'title',
  'authors',
  'formats',
  'languages',
  'isbns',
  'cleanIsbn',
  'publicationDates',
  'publishers',
  'physicalDescriptions',
  'series',
  'subjects',
  'summary',
  'cnb',
  'recordPage',
];

function buildFieldsQuery(fields = KNIHOVNY_FIELDS) {
  return fields.map((f) => `field[]=${encodeURIComponent(f)}`).join('&');
}

export class KnihovnyError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'KnihovnyError';
    this.status = status;
  }
}

export function createKnihovnyClient({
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
    const res = await fetchImpl(KNIHOVNY_BASE + path, {
      // V prohlížeči (userAgent: null) by vlastní User-Agent vyžádal preflight, který API nepovoluje.
      headers: { Accept: 'application/json', ...(userAgent && { 'User-Agent': userAgent }) },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) {
      cacheSet(cache, path, { value: null, expires: now() + cacheTtlMs });
      return null;
    }
    if (!res.ok) {
      throw new KnihovnyError(`Knihovny.cz vrátilo HTTP ${res.status} pro ${path}`, res.status);
    }
    const value = await res.json();
    cacheSet(cache, path, { value, expires: now() + cacheTtlMs });
    return value;
  }

  /** Vyhledá knihu podle ISBN. Ověří shodu normalizovaného ISBN-13, aby se vyhnul falešným shodám. */
  async function lookupIsbn(raw) {
    const isbn13 = toIsbn13(raw);
    if (!isbn13) throw new RangeError(`Neplatné ISBN: ${raw}`);
    const fieldsQuery = buildFieldsQuery();
    const path =
      `/api/v1/search?lookfor=${encodeURIComponent(isbn13)}&type=AllFields` +
      `&filter[]=${encodeURIComponent('record_format_facet_mv:"0/BOOKS/"')}&limit=5&${fieldsQuery}`;
    const data = await getJson(path);
    const records = (data && data.records) || [];
    const matching = records.filter((rec) => extractNormalizedIsbns(rec).includes(isbn13));
    if (matching.length === 0) return null;
    const best =
      matching.find((r) => Array.isArray(r.summary) && r.summary.length > 0 && r.cnb) ||
      matching.find((r) => Array.isArray(r.summary) && r.summary.length > 0) ||
      matching[0];
    const normalized = normalizeKnihovnyRecord(best);
    return { ...normalized, isbn13 };
  }

  /** Fulltextové hledání podle názvu/autora. Preferuje české knihy, při 0 výsledcích volitelně bez jazykového filtru. */
  async function search(query, { limit: max = 5, preferCzech = true, fallbackWithoutLang = true } = {}) {
    const q = String(query ?? '').trim();
    if (!q) return [];
    const fieldsQuery = buildFieldsQuery();
    const baseParams =
      `lookfor=${encodeURIComponent(q)}&type=AllFields` +
      `&filter[]=${encodeURIComponent('record_format_facet_mv:"0/BOOKS/"')}`;

    const runQuery = async (withCzech) => {
      const langPart = withCzech ? `&filter[]=${encodeURIComponent('language:"Czech"')}` : '';
      const path = `/api/v1/search?${baseParams}${langPart}&limit=${max}&${fieldsQuery}`;
      const data = await getJson(path);
      return (data && data.records) || [];
    };

    const records = await runQuery(preferCzech);
    if (preferCzech && fallbackWithoutLang && records.length === 0) {
      return (await runQuery(false)).map(normalizeKnihovnyRecord);
    }
    // Jazyk API většinou nevrací, po filtru na češtinu ho ale známe.
    return records.map(normalizeKnihovnyRecord).map((book) =>
      preferCzech && book.languages.length === 0 ? { ...book, languages: ['Czech'] } : book,
    );
  }

  /** Načte detail konkrétního záznamu podle jeho ID v Knihovny.cz. */
  async function getRecord(id) {
    if (!id || typeof id !== 'string') throw new RangeError(`Neplatné ID záznamu: ${id}`);
    const fieldsQuery = buildFieldsQuery();
    const data = await getJson(`/api/v1/record?id=${encodeURIComponent(id)}&${fieldsQuery}`);
    const rec = data && Array.isArray(data.records) ? data.records[0] : null;
    return rec ? normalizeKnihovnyRecord(rec) : null;
  }

  return { lookupIsbn, search, getRecord, stats, _cache: cache };
}

function parseSingleIsbn13(value) {
  if (typeof value !== 'string') return null;
  const direct = toIsbn13(value);
  if (direct) return direct;
  // Knihovní záznamy často obsahují poznámky v závorce, např. "80-86207-66-8 (váz.)"
  const withoutNotes = value.replace(/\s*\([^)]*\).*$/, '').trim();
  const stripped = toIsbn13(withoutNotes);
  if (stripped) return stripped;
  const match = value.match(/(?:ISBN(?:-1[03])?:?\s*)?([0-9][0-9-\s]{8,16}[0-9Xx])/);
  return match ? toIsbn13(match[1]) : null;
}

export function extractNormalizedIsbns(record) {
  const rawList = [];
  if (Array.isArray(record?.isbns)) rawList.push(...record.isbns);
  if (typeof record?.cleanIsbn === 'string') rawList.push(record.cleanIsbn);
  return [...new Set(rawList.map(parseSingleIsbn13).filter(Boolean))];
}

function cleanAuthorName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/,\s*(?:asi\s+|nar\.\s*|zemř\.\s*|činný\s+|činná\s+)?(?:\d{3,4}\??\s*-\s*(?:\d{3,4}\??)?|-\s*\d{3,4}\??|\d{4}\??)\.?(?:\s*\([^)]*\))?\.?\s*$/, '')
    .replace(/\s*\([^)]*\)\.?\s*$/, '')
    .replace(/,\s*$/, '')
    .trim();
}

function normalizeAuthors(authorsObj) {
  if (!authorsObj) return [];
  const primary = authorsObj.primary;
  let names = [];
  if (Array.isArray(primary)) {
    names = primary.flatMap((item) => {
      if (typeof item === 'string') return [item];
      if (item && typeof item === 'object') return Object.keys(item);
      return [];
    });
  } else if (primary && typeof primary === 'object') {
    names = Object.keys(primary);
  }
  return [...new Set(names.map(cleanAuthorName).filter(Boolean))];
}

function parseYear(dates) {
  if (!Array.isArray(dates)) return null;
  for (const item of dates) {
    const m = typeof item === 'string' && item.match(/\b(1[5-9]\d\d|20\d\d)\b/);
    if (m) return Number(m[1]);
  }
  return null;
}

function parsePages(physicalDescriptions) {
  if (!Array.isArray(physicalDescriptions)) return null;
  for (const desc of physicalDescriptions) {
    if (typeof desc !== 'string') continue;
    const withUnit = desc.match(
      /\b(\d{1,5})\s*(?:nečíslovaných\s+)?(?:stran|pages|listů|str\.|s\.|p\.)(?![\p{L}\p{N}])/iu,
    );
    if (withUnit) {
      const n = Number(withUnit[1]);
      if (n > 0) return n;
    }
    const bare = desc.match(/^\s*(\d{1,5})\s*$/);
    if (bare) {
      const n = Number(bare[1]);
      if (n > 0) return n;
    }
  }
  return null;
}

function normalizeSubjects(subjects) {
  if (!Array.isArray(subjects)) return [];
  const flat = [];
  for (const item of subjects) {
    if (Array.isArray(item)) {
      for (const s of item) {
        if (typeof s === 'string' && s.trim()) flat.push(s.trim());
      }
    } else if (typeof item === 'string' && item.trim()) {
      flat.push(item.trim());
    }
  }
  return [...new Set(flat)];
}

function normalizeDescription(summary) {
  if (!Array.isArray(summary)) return null;
  const parts = [...new Set(summary.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean))];
  return parts.length > 0 ? parts.join('\n\n') : null;
}

function normalizeRecordUrl(recordPage) {
  if (typeof recordPage !== 'string' || !recordPage.trim()) return null;
  const p = recordPage.trim();
  if (/^https?:\/\//i.test(p)) return p;
  return KNIHOVNY_BASE + (p.startsWith('/') ? p : `/${p}`);
}

export function normalizeKnihovnyRecord(r) {
  const isbns = extractNormalizedIsbns(r);
  const rawCnb =
    typeof r?.cnb === 'string'
      ? r.cnb
      : Array.isArray(r?.cnb)
        ? r.cnb.find((v) => typeof v === 'string' && v.trim())
        : null;
  const cnb = typeof rawCnb === 'string' && rawCnb.trim() ? rawCnb.trim() : null;
  const publishers = Array.isArray(r?.publishers)
    ? r.publishers.map((p) => String(p).replace(/[,:;]\s*$/, '').trim()).filter(Boolean)
    : [];

  return {
    source: 'knihovny',
    id: r?.id || null,
    cnb,
    isbn13: isbns[0] ?? null,
    isbns,
    title: r?.title || '',
    authors: normalizeAuthors(r?.authors),
    publishers,
    publishYear: parseYear(r?.publicationDates),
    pages: parsePages(r?.physicalDescriptions),
    languages: Array.isArray(r?.languages) ? r.languages.filter(Boolean) : [],
    subjects: normalizeSubjects(r?.subjects),
    description: normalizeDescription(r?.summary),
    coverUrl: null,
    url: normalizeRecordUrl(r?.recordPage),
  };
}
