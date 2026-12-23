// Agregátor metadat ze zdrojů Knihovny.cz, Apple Books, Google Books, Open Library a Hardcover pro předvyplnění v MVP.
// Priorita:
//  - česká bibliografická pole (title, authors, pages, subjects, description, cnb): Knihovny.cz -> Google -> Apple -> OL
//  - obálka (coverUrl): Apple Books (600×900 Retina) -> Google Books -> Open Library -> Knihovny.cz
//  - série: jen Hardcover, u ostatních polí je poslední v pořadí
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
  { knihovny = null, apple = null, google = null, openLibrary = null, hardcover = null } = {},
  requestedIsbn13 = null,
) {
  const k = knihovny || null;
  const a = apple || null;
  const g = google || null;
  const o = openLibrary || null;
  const h = hardcover || null;

  const usedSources = [];
  if (k) usedSources.push('knihovny');
  if (a) usedSources.push('apple');
  if (g) usedSources.push('google');
  if (o) usedSources.push('openlibrary');
  if (h) usedSources.push('hardcover');

  return {
    isbn13:
      requestedIsbn13 ||
      firstIsbn(k?.isbn13) ||
      firstIsbn(g?.isbn13) ||
      firstIsbn(o?.isbn13) ||
      firstIsbn(a?.isbn13),
    cnb: k?.cnb ?? null,
    title: k?.title || g?.title || a?.title || o?.title || h?.title || '',
    authors: firstNonEmptyArray(k?.authors, g?.authors, a?.authors, o?.authors, h?.authors),
    byStatement: o?.byStatement ?? null,
    publishers: firstNonEmptyArray(k?.publishers, g?.publishers, o?.publishers, h?.publishers),
    publishYear: k?.publishYear ?? g?.publishYear ?? a?.publishYear ?? o?.publishYear ?? h?.publishYear ?? null,
    pages: k?.pages ?? g?.pages ?? o?.pages ?? h?.pages ?? null,
    languages: firstNonEmptyArray(k?.languages, g?.languages, o?.languages, h?.languages),
    subjects: firstNonEmptyArray(k?.subjects, g?.subjects, a?.subjects, o?.subjects, h?.subjects),
    description: k?.description || g?.description || a?.description || h?.description || null,
    coverUrl: a?.coverUrl || g?.coverUrl || o?.coverUrl || k?.coverUrl || h?.coverUrl || null,
    series: h?.series ?? null,
    seriesIndex: h?.seriesIndex ?? null,
    workKey: o?.workKey ?? null,
    editionKey: o?.editionKey ?? null,
    inconsistent: Boolean(o?.inconsistent),
    usedSources,
    urls: {
      knihovny: k?.url ?? null,
      apple: a?.url ?? null,
      google: g?.url ?? null,
      openlibrary: o?.url ?? null,
      hardcover: h?.url ?? null,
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

const mainTitle = (title) => normalizeMatchText(String(title || '').split(':')[0]);

/** Stejné dílo: celý název nebo název bez podtitulu a stejný autor. „Dune“ a „Dune Messiah“ stejné nejsou. */
function sameWork(a, b) {
  if (!a?.title || !b?.title || !a.authors?.length || !b.authors?.length) return false;
  const same = normalizeMatchText(a.title) === normalizeMatchText(b.title) || mainTitle(a.title) === mainTitle(b.title);
  return same && authorsOverlap(a.authors, b.authors);
}

function mergeSearchCandidates({ knihovny = [], apple = [], google = [], openLibrary = [], hardcover = [] }) {
  const buckets = [];

  const add = (sourceKey, list) => {
    for (const item of list) {
      const isbns = getCandidateIsbns(item);
      // Záznam bez ISBN (starší kniha) se podle ISBN nespojí, obálku z Apple Books ale dostat může.
      const primaryIsbn = isbns[0] || null;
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

  // Hardcover popisuje dílo, ne vydání: doplní všechna jeho vydání, ale rok a strany konkrétního vydání nezná.
  const usedWorks = new Set();
  const workFor = (book, isCzechRecord) => {
    const work = hardcover.find((h) => sameWork(h, book));
    if (!work) return null;
    usedWorks.add(work);
    const extra = { ...work, publishYear: null, pages: null };
    return isCzechRecord ? { ...extra, description: null, subjects: [] } : extra;
  };

  const merged = buckets.map((b) =>
    mergeBookMetadata(
      {
        hardcover: workFor(b.knihovny || b.google || b.openLibrary, Boolean(b.knihovny)),
        knihovny: b.knihovny,
        apple: b.apple,
        google: b.google,
        openLibrary: b.openLibrary ? { ...b.openLibrary, isbn13: b.isbn13 } : null,
      },
      b.isbn13,
    ),
  );

  for (const item of unmatchedApple) {
    merged.push(mergeBookMetadata({ apple: item, hardcover: workFor(item, false) }, null));
  }

  for (const work of hardcover) {
    if (!usedWorks.has(work)) merged.push(mergeBookMetadata({ hardcover: work }, null));
  }

  return merged;
}

const DERIVED_WORK =
  /\b(summary|summaries|analysis|workbook|review|study guide|companion|souhrn|shrnuti|resume|resumen|zusammenfassung)\b/;
const isCzech = (book) => book.languages.some((l) => /^(cs|cze|ces|czech)$/i.test(l));

/**
 * Seřadí výsledky podle shody s dotazem a vynechá ty, které s ním nesouvisí.
 * Český překlad se jmenuje jinak než originál, proto zůstává, když má stejného autora jako nejlepší shoda.
 */
export function rankCandidates(query, candidates) {
  const q = normalizeMatchText(query);
  const words = [...new Set(q.split(' ').filter(Boolean))];
  if (words.length === 0) return candidates;

  const scored = candidates.map((book) => {
    const title = normalizeMatchText(book.title);
    const mainTitle = normalizeMatchText(String(book.title).split(/[:/]/)[0]);
    const have = `${title} ${normalizeMatchText(book.authors.join(' '))}`.split(' ');
    const coverage =
      words.filter((w) => have.some((h) => h === w || (w.length > 2 && h.startsWith(w)))).length / words.length;
    let score = coverage;
    if (coverage > 0) {
      if (mainTitle && mainTitle.split(' ').every((w) => words.includes(w))) score += 0.5;
      else if (title.startsWith(`${q} `)) score += 0.3;
    }
    if (title === q) score += 0.1;
    if (DERIVED_WORK.test(title) && !DERIVED_WORK.test(q)) score -= 0.6;
    if (isCzech(book)) score += 0.3;
    if (book.coverUrl) score += 0.05;
    score += 0.02 * book.usedSources.length;
    return { book, coverage, score };
  });
  scored.sort((a, b) => b.score - a.score);

  const best = scored.find((s) => s.coverage === Math.max(...scored.map((x) => x.coverage)));
  if (!best?.coverage) return candidates;
  const kept = scored.filter(
    ({ book, coverage }) =>
      coverage >= best.coverage / 2 ||
      (isCzech(book) &&
        book.authors.length > 0 &&
        best.book.authors.length > 0 &&
        authorsOverlap(book.authors, best.book.authors)),
  );

  // Stejná kniha bez ISBN (e-kniha z Apple Books) vedle už uvedeného vydání nic nepřidá.
  const seen = [];
  return kept
    .map((s) => s.book)
    .filter((book) => {
      const title = normalizeMatchText(book.title);
      const repeated =
        !book.isbn13 && seen.some((s) => s.title === title && authorsOverlap(s.authors, book.authors));
      seen.push({ title, authors: book.authors });
      return !repeated;
    });
}

/**
 * Vyhledá a sloučí metadata knihy podle ISBN nebo textového dotazu přes zadané adaptéry.
 * Dílčí selhání jednoho adaptéru neshodí ostatní; chyby se vrací v objektu `errors`.
 */
export async function lookupBookMetadata(
  queryOrIsbn,
  { knihovny, apple, google, openLibrary, hardcover, limit = 5 } = {},
) {
  const raw = String(queryOrIsbn ?? '').trim();
  if (!raw) throw new RangeError('Vyhledávací dotaz nesmí být prázdný.');

  const isbn13 = toIsbn13(raw);
  const adapters = [
    ['knihovny', knihovny],
    ['apple', apple],
    ['google', google],
    ['openLibrary', openLibrary],
    ['hardcover', hardcover],
  ].filter(([, client]) => Boolean(client));

  if (isbn13) {
    const settled = await Promise.allSettled(adapters.map(([, client]) => client.lookupIsbn(isbn13)));
    const sources = { knihovny: null, apple: null, google: null, openLibrary: null, hardcover: null };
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
      const ref = sources.knihovny || sources.google || sources.openLibrary || sources.hardcover;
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

    const hasAny = Object.values(sources).some(Boolean);
    return {
      mode: 'isbn',
      isbn13,
      book: hasAny ? mergeBookMetadata(sources, isbn13) : null,
      sources,
      errors,
    };
  }

  const settled = await Promise.allSettled(adapters.map(([, client]) => client.search(raw, { limit })));
  const sources = { knihovny: [], apple: [], google: [], openLibrary: [], hardcover: [] };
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
    results: rankCandidates(raw, mergeSearchCandidates(sources)),
    sources,
    errors,
  };
}
