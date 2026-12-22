// Agregátor metadat ze zdrojů Knihovny.cz, Apple Books, Google Books a Open Library pro předvyplnění v MVP.
// Priorita:
//  - česká bibliografická pole (title, authors, pages, subjects, description, cnb): Knihovny.cz -> Google -> Apple -> OL
//  - obálka (coverUrl): Apple Books (600×900 Retina) -> Google Books -> Open Library -> Knihovny.cz
//  - příznak nekonzistence (inconsistent) a klíče díla/vydání (workKey, editionKey): Open Library
import { toIsbn13 } from './isbn.mjs';

function firstNonEmptyArray(...lists) {
  for (const list of lists) {
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [];
}

/** Text pro porovnávání: bez diakritiky a interpunkce, písmena všech abeced zůstanou. */
export function normalizeMatchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function titlesMatch(a, b) {
  const na = normalizeMatchText(a);
  const nb = normalizeMatchText(b);
  if (!na || !nb) return false;
  return na === nb || na.startsWith(nb + ' ') || nb.startsWith(na + ' ');
}

function authorsOverlap(aList, bList) {
  if (!Array.isArray(aList) || !aList.length || !Array.isArray(bList) || !bList.length) return true;
  const aSurnames = aList.map((x) => normalizeMatchText(x).split(' ').pop()).filter(Boolean);
  const bSurnames = bList.map((x) => normalizeMatchText(x).split(' ').pop()).filter(Boolean);
  return aSurnames.some((s) => bSurnames.includes(s));
}

/** Sloučí normalizované záznamy z jednotlivých adaptérů do jednoho objektu pro předvyplnění formuláře. */
export function mergeBookMetadata(
  { knihovny = null, apple = null, google = null, openLibrary = null } = {},
  requestedIsbn13 = null,
) {
  const k = knihovny || null;
  const a = apple || null;
  const g = google || null;
  const o = openLibrary || null;

  const usedSources = [];
  if (k) usedSources.push('knihovny');
  if (a) usedSources.push('apple');
  if (g) usedSources.push('google');
  if (o) usedSources.push('openlibrary');

  return {
    isbn13:
      requestedIsbn13 ||
      firstIsbn(k?.isbn13) ||
      firstIsbn(g?.isbn13) ||
      firstIsbn(o?.isbn13) ||
      firstIsbn(a?.isbn13),
    cnb: k?.cnb ?? null,
    title: k?.title || g?.title || a?.title || o?.title || '',
    authors: firstNonEmptyArray(k?.authors, g?.authors, a?.authors, o?.authors),
    byStatement: o?.byStatement ?? null,
    publishers: firstNonEmptyArray(k?.publishers, g?.publishers, o?.publishers),
    publishYear: k?.publishYear ?? g?.publishYear ?? a?.publishYear ?? o?.publishYear ?? null,
    pages: k?.pages ?? g?.pages ?? o?.pages ?? null,
    languages: firstNonEmptyArray(k?.languages, g?.languages, o?.languages),
    subjects: firstNonEmptyArray(k?.subjects, g?.subjects, a?.subjects, o?.subjects),
    description: k?.description || g?.description || a?.description || null,
    coverUrl: a?.coverUrl || g?.coverUrl || o?.coverUrl || k?.coverUrl || null,
    workKey: o?.workKey ?? null,
    editionKey: o?.editionKey ?? null,
    inconsistent: Boolean(o?.inconsistent),
    usedSources,
    urls: {
      knihovny: k?.url ?? null,
      apple: a?.url ?? null,
      google: g?.url ?? null,
      openlibrary: o?.url ?? null,
    },
  };
}

// Hledání v Open Library vrací `isbn13` jako pole (i prázdné), ostatní zdroje jako řetězec.
function firstIsbn(value) {
  return (Array.isArray(value) ? value[0] : value) || null;
}

function getCandidateIsbns(rec) {
  if (Array.isArray(rec?.isbns) && rec.isbns.length > 0) return rec.isbns;
  if (Array.isArray(rec?.isbn13) && rec.isbn13.length > 0) return rec.isbn13;
  if (typeof rec?.isbn13 === 'string') return [rec.isbn13];
  return [];
}

function mergeSearchCandidates({ knihovny = [], apple = [], google = [], openLibrary = [] }) {
  const buckets = [];
  const standalone = [];

  const add = (sourceKey, list) => {
    for (const item of list) {
      const isbns = getCandidateIsbns(item);
      const primaryIsbn = isbns[0] || null;
      if (!primaryIsbn) {
        standalone.push({ sourceKey, item });
        continue;
      }
      let bucket = buckets.find(
        (b) => !b[sourceKey] && isbns.some((isbn) => b.isbnsSet.has(isbn)),
      );
      if (!bucket) {
        bucket = {
          isbn13: primaryIsbn,
          isbnsSet: new Set(isbns),
          knihovny: null,
          apple: null,
          google: null,
          openLibrary: null,
        };
        buckets.push(bucket);
      } else {
        for (const isbn of isbns) bucket.isbnsSet.add(isbn);
      }
      bucket[sourceKey] = item;
    }
  };

  add('knihovny', knihovny);
  add('google', google);
  add('openLibrary', openLibrary);

  // Apple Books e-knihy nemají tištěné ISBN → spárujeme je podle názvu + autora k existujícím bucketům (pro 600×900 obálky)
  const unmatchedApple = [];
  for (const item of apple) {
    const matchedBucket = buckets.find((b) => {
      if (b.apple) return false;
      const ref = b.knihovny || b.google || b.openLibrary;
      return ref && titlesMatch(ref.title, item.title) && authorsOverlap(ref.authors, item.authors);
    });
    if (matchedBucket) {
      matchedBucket.apple = item;
    } else {
      unmatchedApple.push(item);
    }
  }

  const merged = buckets.map((b) =>
    mergeBookMetadata(
      {
        knihovny: b.knihovny,
        apple: b.apple,
        google: b.google,
        openLibrary: b.openLibrary ? { ...b.openLibrary, isbn13: b.isbn13 } : null,
      },
      b.isbn13,
    ),
  );

  for (const item of unmatchedApple) {
    merged.push(mergeBookMetadata({ apple: item }, null));
  }

  for (const { sourceKey, item } of standalone) {
    merged.push(mergeBookMetadata({ [sourceKey]: item }, null));
  }

  return merged;
}

/**
 * Vyhledá a sloučí metadata knihy podle ISBN nebo textového dotazu přes zadané adaptéry.
 * Dílčí selhání jednoho adaptéru neshodí ostatní; chyby se vrací v objektu `errors`.
 */
export async function lookupBookMetadata(
  queryOrIsbn,
  { knihovny, apple, google, openLibrary, limit = 5 } = {},
) {
  const raw = String(queryOrIsbn ?? '').trim();
  if (!raw) throw new RangeError('Vyhledávací dotaz nesmí být prázdný.');

  const isbn13 = toIsbn13(raw);
  const adapters = [
    ['knihovny', knihovny],
    ['apple', apple],
    ['google', google],
    ['openLibrary', openLibrary],
  ].filter(([, client]) => Boolean(client));

  if (isbn13) {
    const settled = await Promise.allSettled(adapters.map(([, client]) => client.lookupIsbn(isbn13)));
    const sources = { knihovny: null, apple: null, google: null, openLibrary: null };
    const errors = {};

    settled.forEach((res, idx) => {
      const [name] = adapters[idx];
      if (res.status === 'fulfilled') {
        sources[name] = res.value || null;
      } else {
        errors[name] = res.reason?.message || String(res.reason);
      }
    });

    // Pokud Apple Books nenašlo tištěné ISBN přímo, zkusíme najít ostrou 600×900 obálku podle názvu + autora
    if (apple && !sources.apple) {
      const ref = sources.knihovny || sources.google || sources.openLibrary;
      if (ref?.title) {
        const q = [ref.title, ref.authors?.[0]].filter(Boolean).join(' ');
        try {
          const candidates = await apple.search(q, { limit: 3 });
          const match = candidates.find(
            (c) => c.coverUrl && titlesMatch(ref.title, c.title) && authorsOverlap(ref.authors, c.authors),
          );
          if (match) sources.apple = match;
        } catch {
          // doplňkové vyhledání obálky nesmí shodit výsledek
        }
      }
    }

    const hasAny = Boolean(sources.knihovny || sources.apple || sources.google || sources.openLibrary);
    return {
      mode: 'isbn',
      isbn13,
      book: hasAny ? mergeBookMetadata(sources, isbn13) : null,
      sources,
      errors,
    };
  }

  const settled = await Promise.allSettled(adapters.map(([, client]) => client.search(raw, { limit })));
  const sources = { knihovny: [], apple: [], google: [], openLibrary: [] };
  const errors = {};

  settled.forEach((res, idx) => {
    const [name] = adapters[idx];
    if (res.status === 'fulfilled') {
      sources[name] = Array.isArray(res.value) ? res.value : [];
    } else {
      errors[name] = res.reason?.message || String(res.reason);
    }
  });

  return {
    mode: 'search',
    query: raw,
    results: mergeSearchCandidates(sources),
    sources,
    errors,
  };
}
