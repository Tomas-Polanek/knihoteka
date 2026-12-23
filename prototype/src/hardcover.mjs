// Klient Hardcover (GraphQL, https://docs.hardcover.app/api/getting-started/) pro anglické knihy, série a obálky.
// Token patří jen na server a nesmí se objevit v chybových hláškách. Limit bezplatného účtu je 60 dotazů za minutu.
import { toIsbn13 } from './isbn.mjs';
import { cacheSet, DEFAULT_UA } from './openlibrary.mjs';

export const HARDCOVER_URL = 'https://api.hardcover.app/v1/graphql';

const SEARCH = `query Search($q: String!, $n: Int!) {
  search(query: $q, query_type: "Book", per_page: $n, page: 1) { error results }
}`;

// Vydání dá přesné údaje k ISBN, hledání k němu přidá sérii, žánry a popis díla.
const BY_ISBN = `query ByIsbn($q: String!) {
  editions(where: { isbn_13: { _eq: $q } }, limit: 1) {
    title subtitle pages release_year cached_image cached_contributors
    language { language }
    publisher { name }
  }
  search(query: $q, query_type: "Book", per_page: 1, page: 1) { error results }
}`;

export class HardcoverError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'HardcoverError';
    this.status = status;
  }
}

export function createHardcoverClient({
  token,
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_UA,
  cacheTtlMs = 30 * 60 * 1000,
  timeoutMs = 6000,
  now = () => Date.now(),
} = {}) {
  const bearer = String(token ?? '').trim().replace(/^Bearer\s+/i, '');
  const cache = new Map();
  let blockedUntil = 0;

  async function request(query, variables) {
    const key = JSON.stringify([query === BY_ISBN, variables]);
    const hit = cache.get(key);
    if (hit && hit.expires > now()) return hit.value;
    if (!bearer) throw new HardcoverError('Chybí token Hardcover', 401);
    // Po vyčerpání limitu se neptáme, ostatní katalogy na Hardcover nečekají.
    if (blockedUntil > now()) throw new HardcoverError('Hardcover má vyčerpaný limit dotazů', 429);

    let res;
    let body;
    try {
      res = await fetchImpl(HARDCOVER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': userAgent,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) body = await res.json();
    } catch (err) {
      throw new HardcoverError(
        err?.name === 'TimeoutError' ? 'Hardcover neodpověděl včas' : 'Hardcover požadavek selhal',
        502,
      );
    }
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after'));
      blockedUntil = now() + (seconds > 0 ? seconds : 60) * 1000;
    }
    if (!res.ok) throw new HardcoverError(`Hardcover vrátil HTTP ${res.status}`, res.status);
    if (body?.errors?.length || !body?.data) throw new HardcoverError('Hardcover dotaz odmítl', 502);
    if (body.data.search?.error) throw new HardcoverError('Hardcover hledání selhalo', 502);
    cacheSet(cache, key, { value: body.data, expires: now() + cacheTtlMs });
    return body.data;
  }

  const documents = (data) => (data.search?.results?.hits ?? []).map((h) => h?.document).filter((d) => d?.title);

  /** Hledání vrací díla, ne vydání: ISBN chybí schválně, seznam u díla míchá vydání i překlady. */
  async function search(query, { limit = 5 } = {}) {
    const q = String(query ?? '').trim();
    if (!q) return [];
    return documents(await request(SEARCH, { q, n: limit })).map(normalizeHardcoverBook);
  }

  async function lookupIsbn(raw) {
    const isbn13 = toIsbn13(raw);
    if (!isbn13) throw new RangeError(`Neplatné ISBN: ${raw}`);
    const data = await request(BY_ISBN, { q: isbn13 });
    const edition = data.editions?.[0];
    if (!edition?.title) return null;
    const doc = documents(data).find((d) => (d.isbns ?? []).some((i) => toIsbn13(i) === isbn13));
    const work = doc ? normalizeHardcoverBook(doc) : null;
    const authors = (Array.isArray(edition.cached_contributors) ? edition.cached_contributors : [])
      .filter((c) => !c?.contribution || c.contribution === 'Author')
      .map((c) => c?.author?.name)
      .filter(Boolean);
    return {
      ...(work ?? normalizeHardcoverBook({})),
      isbn13,
      isbns: [isbn13],
      title: fullTitle(edition),
      authors: authors.length > 0 ? authors : work?.authors ?? [],
      publishers: edition.publisher?.name ? [edition.publisher.name] : [],
      publishYear: positive(edition.release_year),
      pages: positive(edition.pages),
      languages: edition.language?.language ? [edition.language.language] : [],
      coverUrl: httpsUrl(edition.cached_image?.url) ?? work?.coverUrl ?? null,
    };
  }

  return { search, lookupIsbn };
}

const positive = (n) => (Number.isInteger(n) && n > 0 ? n : null);
const httpsUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);

function fullTitle({ title = '', subtitle }) {
  return subtitle && !title.includes(subtitle) ? `${title}: ${subtitle}` : title;
}

export function normalizeHardcoverBook(doc) {
  const series = doc.featured_series?.series?.name?.trim() || null;
  const position = doc.featured_series?.position ?? doc.featured_series_position;
  return {
    source: 'hardcover',
    isbn13: null,
    isbns: [],
    title: fullTitle(doc),
    authors: Array.isArray(doc.author_names) ? doc.author_names.filter(Boolean) : [],
    publishers: [],
    publishYear: positive(doc.release_year),
    pages: positive(doc.pages),
    languages: [],
    subjects: Array.isArray(doc.genres) ? doc.genres.filter(Boolean) : [],
    description: doc.description?.trim() || null,
    coverUrl: httpsUrl(doc.image?.url),
    series,
    seriesIndex: series && Number.isFinite(position) && position >= 0 ? position : null,
    url: doc.slug ? `https://hardcover.app/books/${doc.slug}` : null,
  };
}
