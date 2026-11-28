// Agregátor metadat ze zdrojů Knihovny.cz, Google Books a Open Library pro předvyplnění v MVP.
// Priorita:
//  - česká bibliografická pole (title, authors, pages, subjects, description, cnb): Knihovny.cz -> Google -> OL
//  - obálka (coverUrl): Google Books -> Open Library
//  - příznak nekonzistence (inconsistent) a klíče díla/vydání (workKey, editionKey): Open Library
import { toIsbn13 } from './isbn.mjs';

function firstNonEmptyArray(...lists) {
  for (const list of lists) {
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [];
}

/** Sloučí normalizované záznamy z jednotlivých adaptérů do jednoho objektu pro předvyplnění formuláře. */
export function mergeBookMetadata({ knihovny = null, google = null, openLibrary = null } = {}, requestedIsbn13 = null) {
  const k = knihovny || null;
  const g = google || null;
  const o = openLibrary || null;

  const usedSources = [];
  if (k) usedSources.push('knihovny');
  if (g) usedSources.push('google');
  if (o) usedSources.push('openlibrary');

  return {
    isbn13: requestedIsbn13 || k?.isbn13 || g?.isbn13 || o?.isbn13 || null,
    cnb: k?.cnb ?? null,
    title: k?.title || g?.title || o?.title || '',
    authors: firstNonEmptyArray(k?.authors, g?.authors, o?.authors),
    byStatement: o?.byStatement ?? null,
    publishers: firstNonEmptyArray(k?.publishers, g?.publishers, o?.publishers),
    publishYear: k?.publishYear ?? g?.publishYear ?? o?.publishYear ?? null,
    pages: k?.pages ?? g?.pages ?? o?.pages ?? null,
    languages: firstNonEmptyArray(k?.languages, g?.languages, o?.languages),
    subjects: firstNonEmptyArray(k?.subjects, g?.subjects, o?.subjects),
    description: k?.description || g?.description || null,
    coverUrl: g?.coverUrl || o?.coverUrl || k?.coverUrl || null,
    workKey: o?.workKey ?? null,
    editionKey: o?.editionKey ?? null,
    inconsistent: Boolean(o?.inconsistent),
    usedSources,
    urls: {
      knihovny: k?.url ?? null,
      google: g?.url ?? null,
      openlibrary: o?.url ?? null,
    },
  };
}

function getCandidateIsbns(rec) {
  if (Array.isArray(rec?.isbns) && rec.isbns.length > 0) return rec.isbns;
  if (Array.isArray(rec?.isbn13) && rec.isbn13.length > 0) return rec.isbn13;
  if (typeof rec?.isbn13 === 'string') return [rec.isbn13];
  return [];
}

function mergeSearchCandidates({ knihovny = [], google = [], openLibrary = [] }) {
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

  const merged = buckets.map((b) =>
    mergeBookMetadata(
      {
        knihovny: b.knihovny,
        google: b.google,
        openLibrary: b.openLibrary ? { ...b.openLibrary, isbn13: b.isbn13 } : null,
      },
      b.isbn13,
    ),
  );

  for (const { sourceKey, item } of standalone) {
    merged.push(
      mergeBookMetadata(
        { [sourceKey]: item },
        null,
      ),
    );
  }

  return merged;
}

/**
 * Vyhledá a sloučí metadata knihy podle ISBN nebo textového dotazu přes zadané adaptéry.
 * Dílčí selhání jednoho adaptéru neshodí ostatní; chyby se vrací v objektu `errors`.
 */
export async function lookupBookMetadata(queryOrIsbn, { knihovny, google, openLibrary, limit = 5 } = {}) {
  const raw = String(queryOrIsbn ?? '').trim();
  if (!raw) throw new RangeError('Vyhledávací dotaz nesmí být prázdný.');

  const isbn13 = toIsbn13(raw);
  const adapters = [
    ['knihovny', knihovny],
    ['google', google],
    ['openLibrary', openLibrary],
  ].filter(([, client]) => Boolean(client));

  if (isbn13) {
    const settled = await Promise.allSettled(adapters.map(([, client]) => client.lookupIsbn(isbn13)));
    const sources = { knihovny: null, google: null, openLibrary: null };
    const errors = {};

    settled.forEach((res, idx) => {
      const [name] = adapters[idx];
      if (res.status === 'fulfilled') {
        sources[name] = res.value || null;
      } else {
        errors[name] = res.reason?.message || String(res.reason);
      }
    });

    const hasAny = Boolean(sources.knihovny || sources.google || sources.openLibrary);
    return {
      mode: 'isbn',
      isbn13,
      book: hasAny ? mergeBookMetadata(sources, isbn13) : null,
      sources,
      errors,
    };
  }

  const settled = await Promise.allSettled(adapters.map(([, client]) => client.search(raw, { limit })));
  const sources = { knihovny: [], google: [], openLibrary: [] };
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
