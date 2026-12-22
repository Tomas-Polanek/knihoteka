// Klient Apple Books / iTunes Search API (zdarma, bez klíče, ostré 600×900 obálky pro ČR).
import { toIsbn13 } from './isbn.mjs';
import { cacheSet, createRateLimiter, DEFAULT_UA } from './openlibrary.mjs';

export const APPLE_BOOKS_BASE = 'https://itunes.apple.com';

export class AppleBooksError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'AppleBooksError';
    this.status = status;
  }
}

function stripHtml(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const clean = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean || null;
}

function upgradeArtworkUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  return url
    .trim()
    .replace(/^http:\/\//i, 'https://')
    .replace(/\/\d+x\d+bb(\.[a-z]+)$/i, '/600x900bb$1');
}

function parseYear(releaseDate) {
  const m = typeof releaseDate === 'string' && releaseDate.match(/\b(1[5-9]\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

export function normalizeAppleBook(item) {
  if (!item || typeof item !== 'object') return null;
  const title = typeof item.trackName === 'string' ? item.trackName.trim() : '';
  if (!title) return null;

  const authors =
    typeof item.artistName === 'string' && item.artistName.trim()
      ? item.artistName
          .split(/\s*[,&]\s*/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const genres = Array.isArray(item.genres)
    ? item.genres
        .map((g) => String(g || '').trim())
        .filter((g) => g && !/^(books|knihy|ebooks|e-knihy)$/i.test(g))
    : [];

  const coverUrl = upgradeArtworkUrl(item.artworkUrl100 || item.artworkUrl60 || null);

  return {
    source: 'apple',
    id: item.trackId != null ? String(item.trackId) : null,
    isbn13: null,
    isbns: [],
    title,
    authors,
    publishers: [],
    publishYear: parseYear(item.releaseDate),
    pages: null,
    languages: [],
    subjects: genres,
    description: stripHtml(item.description),
    coverUrl,
    url: typeof item.trackViewUrl === 'string' ? item.trackViewUrl : null,
  };
}

export function createAppleBooksClient({
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_UA,
  country = 'cz',
  perSecond = 5,
  cacheTtlMs = 30 * 60 * 1000,
  timeoutMs = 10000,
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
    const fullUrl = `${APPLE_BOOKS_BASE}${path}`;
    let res;
    let value;
    try {
      res = await fetchImpl(fullUrl, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        throw new AppleBooksError(`Apple Books vrátilo HTTP ${res.status}`, res.status);
      }
      value = await res.json();
    } catch (err) {
      if (err instanceof AppleBooksError) throw err;
      throw new AppleBooksError(
        `Apple Books požadavek selhal (${err?.message || 'síťová chyba'})`,
        502,
      );
    }
    cacheSet(cache, path, { value, expires: now() + cacheTtlMs });
    return value;
  }

  async function lookupIsbn(raw) {
    const isbn13 = toIsbn13(raw);
    if (!isbn13) throw new RangeError(`Neplatné ISBN: ${raw}`);
    const data = await getJson(`/lookup?isbn=${encodeURIComponent(isbn13)}&country=${encodeURIComponent(country)}`);
    const results = Array.isArray(data?.results) ? data.results : [];
    const normalized = results.map(normalizeAppleBook).filter(Boolean);
    if (!normalized.length) return null;
    return { ...normalized[0], isbn13, isbns: [isbn13] };
  }

  async function search(query, { limit: max = 5 } = {}) {
    const q = String(query ?? '').trim();
    if (!q) return [];
    const data = await getJson(
      `/search?term=${encodeURIComponent(q)}&media=ebook&country=${encodeURIComponent(country)}&limit=${max}`,
    );
    const results = Array.isArray(data?.results) ? data.results : [];
    return results.map(normalizeAppleBook).filter(Boolean);
  }

  return { lookupIsbn, search, stats, _cache: cache };
}
