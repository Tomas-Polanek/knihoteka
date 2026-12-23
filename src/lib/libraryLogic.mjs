import { computeProgressPct, sortReadingsForDetail } from "./readingLogic.mjs";

/**
 * Agreguje seznam knih a jejich záznamů čtení do podoby připravené pro knihovnu.
 * @param {any[]} books
 * @param {any[]} readings
 */
export function aggregateLibraryBooks(books, readings) {
  const byBook = new Map();
  for (const r of readings) {
    const list = byBook.get(r.book_id);
    if (list) list.push(r);
    else byBook.set(r.book_id, [r]);
  }

  return books.map((book) => {
    const bookReadings = sortReadingsForDetail(byBook.get(book.id) ?? []);
    const activeReading = bookReadings.find((r) => r.status === "reading") ?? null;
    const isReading = activeReading !== null;
    const finishedReadings = bookReadings.filter((r) => r.status === "finished");
    const abandonedCount = bookReadings.filter((r) => r.status === "abandoned").length;
    const latestReading = bookReadings[0] ?? null;
    const isAbandoned = !isReading && latestReading?.status === "abandoned";

    let lastFinished = null;
    for (const r of finishedReadings) {
      if (r.finished_on && (!lastFinished || r.finished_on > lastFinished)) {
        lastFinished = r.finished_on;
      }
    }

    const ratings = bookReadings
      .map((r) => r.rating)
      .filter((r) => typeof r === "number" && Number.isFinite(r));
    const avgRating =
      ratings.length > 0
        ? Math.round((ratings.reduce((sum, r) => sum + r, 0) / ratings.length) * 10) / 10
        : null;

    const currentPage = activeReading?.progress_pages ?? null;
    const currentPct = activeReading ? computeProgressPct(activeReading, book.pages) : null;

    return {
      ...book,
      summary: {
        book_id: book.id,
        finished_count: finishedReadings.length,
        abandoned_count: abandonedCount,
        is_reading: isReading,
        is_abandoned: isAbandoned,
        last_finished: lastFinished,
        avg_rating: avgRating,
        current_page: currentPage,
        current_pct: currentPct,
        active_reading: activeReading,
        latest_reading: latestReading,
      },
    };
  });
}

function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Vyhledá shodu v metadatech knihy (název, autoři, série, ISBN-13 vč. pomlček, žánry, překladatel).
 * Porovnává bez rozlišení velikosti písmen a české diakritiky.
 * @param {any} book
 * @param {string} query
 * @returns {boolean}
 */
export function matchesBookSearch(book, query) {
  const q = typeof query === "string" ? normalizeSearchText(query).trim() : "";
  if (!q) return true;

  const hay = normalizeSearchText(
    [
      book.title ?? "",
      ...(Array.isArray(book.authors) ? book.authors : []),
      book.series ?? "",
      book.isbn13 ?? "",
      ...(Array.isArray(book.genres) ? book.genres : []),
      ...(Array.isArray(book.tags) ? book.tags : []),
      book.translator ?? "",
    ].join(" ")
  );

  if (hay.includes(q)) return true;

  const qCompact = q.replace(/[\s-]/g, "");
  if (qCompact.length >= 3 && /^[0-9x]+$/.test(qCompact) && typeof book.isbn13 === "string") {
    const isbnCompact = book.isbn13.replace(/[\s-]/g, "").toLowerCase();
    if (isbnCompact.includes(qCompact)) return true;
  }

  return false;
}

function descNumNullable(a, b) {
  if (a != null && b != null) return a === b ? 0 : b - a;
  if (a != null) return -1;
  if (b != null) return 1;
  return 0;
}

function descStrNullable(a, b) {
  if (a != null && b != null) {
    if (a === b) return 0;
    return a > b ? -1 : 1;
  }
  if (a != null) return -1;
  if (b != null) return 1;
  return 0;
}

/**
 * Vyfiltruje a seřadí knihy pro Knihovnu a záložku Chci číst.
 * @param {any[]} books
 * @param {{
 *   mode: "library" | "want";
 *   filter: "all" | "reading" | "finished" | "want" | "abandoned" | "series";
 *   search: string;
 *   sort: "newest" | "lastFinished" | "rating" | "finishedCount" | "title" | "year" | "pages";
 * }} options
 */
export function filterAndSortLibraryBooks(books, options) {
  const { mode, filter, search, sort, tag = null } = options;

  return books
    .filter((b) => {
      if (mode === "want" || filter === "want") return Boolean(b.want_to_read);
      if (filter === "reading") return Boolean(b.summary?.is_reading);
      if (filter === "finished") return (b.summary?.finished_count ?? 0) > 0;
      if (filter === "abandoned") return Boolean(b.summary?.is_abandoned);
      if (filter === "series") return Boolean(b.series?.trim());
      return true;
    })
    .filter((b) => {
      if (!tag) return true;
      return Array.isArray(b.tags) && b.tags.includes(tag);
    })
    .filter((b) => matchesBookSearch(b, search))
    .sort((a, b) => {
      let cmp = 0;

      if (sort === "lastFinished") {
        cmp = descStrNullable(a.summary?.last_finished ?? null, b.summary?.last_finished ?? null);
        if (cmp === 0) cmp = descStrNullable(a.created_at ?? null, b.created_at ?? null);
      } else if (sort === "rating") {
        cmp = descNumNullable(a.summary?.avg_rating ?? null, b.summary?.avg_rating ?? null);
        if (cmp === 0) cmp = descStrNullable(a.summary?.last_finished ?? null, b.summary?.last_finished ?? null);
        if (cmp === 0) cmp = descStrNullable(a.created_at ?? null, b.created_at ?? null);
      } else if (sort === "finishedCount") {
        cmp = (b.summary?.finished_count ?? 0) - (a.summary?.finished_count ?? 0);
        if (cmp === 0) cmp = descStrNullable(a.summary?.last_finished ?? null, b.summary?.last_finished ?? null);
        if (cmp === 0) cmp = descStrNullable(a.created_at ?? null, b.created_at ?? null);
      } else if (sort === "title") {
        cmp = (a.title ?? "").localeCompare(b.title ?? "", "cs");
        if (cmp === 0) cmp = descStrNullable(a.created_at ?? null, b.created_at ?? null);
      } else if (sort === "year") {
        cmp = descNumNullable(a.publish_year ?? null, b.publish_year ?? null);
      } else if (sort === "pages") {
        cmp = descNumNullable(a.pages ?? null, b.pages ?? null);
      } else {
        cmp = descStrNullable(a.created_at ?? null, b.created_at ?? null);
        if (cmp === 0) cmp = (b.id ?? 0) - (a.id ?? 0);
      }

      if (cmp !== 0) return cmp;
      return (a.title ?? "").localeCompare(b.title ?? "", "cs");
    });
}

function parseSeriesIndex(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : Infinity;
  if (typeof val === "string") {
    const trimmed = val.trim().replace(",", ".");
    if (!trimmed) return Infinity;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : Infinity;
  }
  return Infinity;
}

/**
 * Vrátí knihy patřící do stejné série jako zadaná kniha, seřazené podle pořadí v sérii.
 * @param {any[]} allBooks
 * @param {any} book
 */
export function getSeriesBooks(allBooks, book) {
  const seriesKey = typeof book?.series === "string" ? book.series.trim().toLowerCase() : "";
  if (!seriesKey || !Array.isArray(allBooks)) return [];

  return allBooks
    .filter(
      (b) => typeof b?.series === "string" && b.series.trim().toLowerCase() === seriesKey
    )
    .sort((a, b) => {
      const aIdx = parseSeriesIndex(a.series_index);
      const bIdx = parseSeriesIndex(b.series_index);
      if (aIdx !== bIdx) return aIdx - bIdx;

      const aYear = typeof a.publish_year === "number" ? a.publish_year : Infinity;
      const bYear = typeof b.publish_year === "number" ? b.publish_year : Infinity;
      if (aYear !== bYear) return aYear - bYear;

      return (a.title ?? "").localeCompare(b.title ?? "", "cs");
    });
}

/** Stav dílu pro přehled série. */
export function seriesPartStatus(book) {
  const s = book.summary;
  if (s?.is_reading) return "reading";
  if (s?.finished_count > 0) return "finished";
  if (s?.is_abandoned) return "abandoned";
  return null;
}

/**
 * Co je ze série přečtené a co je další na řadě. Víc vydání téhož dílu se počítá jednou.
 * `next` je kniha na řadě, `missing` číslo dílu, který by na řadě byl, ale v knihovně chybí.
 * @param {any[]} books knihy jedné série se souhrnem čtení
 */
export function summarizeSeries(books) {
  const sorted = getSeriesBooks(books, books[0]);
  const parts = new Map();
  for (const b of sorted) {
    const index = parseSeriesIndex(b.series_index);
    const key = index === Infinity ? `id-${b.id}` : index;
    if (!parts.has(key)) parts.set(key, { index, books: [] });
    parts.get(key).books.push(b);
  }
  const has = (part, status) => part.books.some((b) => seriesPartStatus(b) === status);
  const list = [...parts.values()];
  const reading = list.find((p) => has(p, "reading")) ?? null;
  const untouched = (p) => p.books.every((b) => seriesPartStatus(b) === null);
  // Pokračuje se za posledním čteným dílem; přeskočené starší díly přijdou na řadu až po něm.
  const lastTouched = list.findLastIndex((p) => !untouched(p));
  const following = list.slice(lastTouched + 1).find(untouched);
  const next = following ?? list.find(untouched) ?? null;

  const expected = Math.floor(list[lastTouched]?.index ?? 0) + 1;
  const missing =
    following && Number.isFinite(following.index) && expected < Math.floor(following.index)
      ? expected
      : null;
  return {
    name: sorted[0].series.trim(),
    books: sorted,
    total: list.length,
    finished: list.filter((p) => has(p, "finished")).length,
    reading: reading?.books.find((b) => seriesPartStatus(b) === "reading") ?? null,
    next: missing === null ? next?.books[0] ?? null : null,
    missing,
  };
}

/** Všechny série v knihovně: nejdřív rozečtené, pak nezačaté, nakonec dočtené. */
export function listSeries(books) {
  const groups = new Map();
  for (const b of books) {
    const key = b.series?.trim().toLowerCase();
    if (!key) continue;
    if (groups.has(key)) groups.get(key).push(b);
    else groups.set(key, [b]);
  }
  const rank = (s) => (s.finished === s.total ? 2 : s.finished > 0 || s.reading ? 0 : 1);
  return [...groups.values()]
    .map(summarizeSeries)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "cs"));
}

/** Vrátí všechny unikátní štítky/poličky napříč knihami seřazené podle četnosti a abecedy. */
export function extractAllTags(books) {
  if (!Array.isArray(books)) return [];
  const counts = new Map();
  for (const b of books) {
    if (!Array.isArray(b?.tags)) continue;
    for (const raw of b.tags) {
      const t = String(raw || "").trim();
      if (!t) continue;
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "cs"))
    .map(([tag, count]) => ({ tag, count }));
}

/**
 * Knihy, ze kterých seznam vychází: v Chci číst jen ty označené, v Knihovně všechny.
 * Prázdný výsledek znamená prázdný seznam, ne jen filtr bez shody.
 * @param {any[]} books
 * @param {"library" | "want"} mode
 */
export function booksOnList(books, mode) {
  return mode === "want" ? books.filter((b) => b.want_to_read) : books;
}
