import { sortReadingsForDetail } from "./readingLogic.mjs";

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
    let currentPct = null;
    if (activeReading) {
      if (typeof activeReading.progress_pct === "number" && Number.isFinite(activeReading.progress_pct)) {
        currentPct = activeReading.progress_pct;
      } else if (
        typeof activeReading.progress_pages === "number" &&
        typeof book.pages === "number" &&
        book.pages > 0
      ) {
        currentPct = Math.min(
          100,
          Math.max(0, Math.round((activeReading.progress_pages / book.pages) * 100))
        );
      }
    }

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
 *   filter: "all" | "reading" | "finished" | "want" | "abandoned";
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
