import { formatMonthFromIso, isValidIsoDate } from "./readingLogic.mjs";
import { plural, t } from "./i18n.mjs";

const PRECISION_RANK = {
  day: 3,
  month: 2,
  year: 1,
};

function getPrecision(reading) {
  const p = reading?.date_precision;
  if (p === "day" || p === "month" || p === "year") return p;
  return "day";
}

function isValidFinishedItem(item) {
  if (!item || !item.reading) return false;
  if (item.reading.status !== "finished") return false;
  return isValidIsoDate(item.reading.finished_on);
}

function compareTimelineItemsDesc(a, b) {
  const aDate = a.reading.finished_on;
  const bDate = b.reading.finished_on;
  if (aDate !== bDate) return aDate > bDate ? -1 : 1;

  const aPrec = PRECISION_RANK[getPrecision(a.reading)] ?? 0;
  const bPrec = PRECISION_RANK[getPrecision(b.reading)] ?? 0;
  if (aPrec !== bPrec) return bPrec - aPrec;

  return (b.reading.id ?? 0) - (a.reading.id ?? 0);
}

/**
 * Spojí seznamy knih a čtení do položek časové osy (pouze dočtená čtení s platným `finished_on`),
 * seřazených sestupně podle data dočtení, přesnosti a ID čtení.
 * @param {any[]} books
 * @param {any[]} readings
 * @returns {{ book: any; reading: any }[]}
 */
export function buildTimelineItems(books, readings) {
  if (!Array.isArray(books) || !Array.isArray(readings)) return [];

  const bookById = new Map();
  for (const book of books) {
    if (book && typeof book.id === "number") {
      bookById.set(book.id, book);
    }
  }

  const items = [];
  for (const reading of readings) {
    if (!reading || reading.status !== "finished") continue;
    if (!isValidIsoDate(reading.finished_on)) continue;
    const book = bookById.get(reading.book_id);
    if (!book) continue;
    items.push({ book, reading });
  }

  items.sort(compareTimelineItemsDesc);
  return items;
}

/**
 * Vrátí seznam unikátních roků dočtení seřazený sestupně.
 * @param {{ book?: any; reading: any }[]} items
 * @returns {number[]}
 */
export function getAvailableYears(items) {
  if (!Array.isArray(items)) return [];
  const years = new Set();
  for (const item of items) {
    if (!isValidFinishedItem(item)) continue;
    const year = Number(item.reading.finished_on.slice(0, 4));
    if (Number.isInteger(year)) {
      years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Spočítá roční statistiky (pro zadaný rok nebo pro všechny roky při `year === null | undefined`).
 * @param {{ book?: any; reading: any }[]} items
 * @param {number | null} [year]
 * @returns {{
 *   year: number | null;
 *   finishedCount: number;
 *   uniqueBooksCount: number;
 *   totalPages: number;
 *   booksWithPagesCount: number;
 *   averageRating: number | null;
 *   ratedCount: number;
 * }}
 */
export function computeYearStats(items, year = null) {
  const allYears = year === null || year === undefined;
  const targetYear =
    !allYears && typeof year === "number" && Number.isInteger(year) ? year : null;

  if (!allYears && targetYear === null) {
    return {
      year: null,
      finishedCount: 0,
      uniqueBooksCount: 0,
      totalPages: 0,
      booksWithPagesCount: 0,
      averageRating: null,
      ratedCount: 0,
    };
  }

  if (!Array.isArray(items)) {
    return {
      year: targetYear,
      finishedCount: 0,
      uniqueBooksCount: 0,
      totalPages: 0,
      booksWithPagesCount: 0,
      averageRating: null,
      ratedCount: 0,
    };
  }

  let finishedCount = 0;
  const uniqueBookIds = new Set();
  let totalPages = 0;
  let booksWithPagesCount = 0;
  let ratingSum = 0;
  let ratedCount = 0;

  for (const item of items) {
    if (!isValidFinishedItem(item)) continue;
    const itemYear = Number(item.reading.finished_on.slice(0, 4));
    if (targetYear !== null && itemYear !== targetYear) continue;

    finishedCount += 1;
    const bookId = item.book?.id ?? item.reading.book_id;
    if (bookId !== undefined && bookId !== null) {
      uniqueBookIds.add(bookId);
    }

    const pages = item.book?.pages;
    if (typeof pages === "number" && Number.isFinite(pages)) {
      const wholePages = Math.trunc(pages);
      if (wholePages > 0) {
        totalPages += wholePages;
        booksWithPagesCount += 1;
      }
    }

    const rating = item.reading.rating;
    if (typeof rating === "number" && Number.isFinite(rating) && rating >= 1 && rating <= 10) {
      ratingSum += rating;
      ratedCount += 1;
    }
  }

  const averageRating =
    ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 10) / 10 : null;

  return {
    year: targetYear,
    finishedCount,
    uniqueBooksCount: uniqueBookIds.size,
    totalPages,
    booksWithPagesCount,
    averageRating,
    ratedCount,
  };
}

/**
 * Seskupí dočtené položky podle roku (sestupně) a uvnitř podle měsíce (`YYYY-MM` sestupně)
 * pro přesnosti `"day"` / `"month"`, případně do samostatné skupiny `"Celý rok"` na konci roku
 * pro přesnost `"year"`.
 * @param {{ book?: any; reading: any }[]} items
 * @returns {{
 *   year: number;
 *   label: string;
 *   finishedCount: number;
 *   groups: {
 *     key: string;
 *     kind: "month" | "yearOnly";
 *     year: number;
 *     month: number | null;
 *     label: string;
 *     items: { book?: any; reading: any }[];
 *   }[];
 * }[]}
 */
export function groupTimelineByYearAndMonth(items) {
  if (!Array.isArray(items)) return [];

  /** @type {Map<number, { months: Map<string, { month: number; items: any[] }>; yearOnly: any[] }>} */
  const byYear = new Map();

  for (const item of items) {
    if (!isValidFinishedItem(item)) continue;
    const iso = item.reading.finished_on;
    const year = Number(iso.slice(0, 4));
    const precision = getPrecision(item.reading);

    let yearBucket = byYear.get(year);
    if (!yearBucket) {
      yearBucket = { months: new Map(), yearOnly: [] };
      byYear.set(year, yearBucket);
    }

    if (precision === "year") {
      yearBucket.yearOnly.push(item);
      continue;
    }

    const ym = iso.slice(0, 7);
    const month = Number(iso.slice(5, 7));
    let monthBucket = yearBucket.months.get(ym);
    if (!monthBucket) {
      monthBucket = { month, items: [] };
      yearBucket.months.set(ym, monthBucket);
    }
    monthBucket.items.push(item);
  }

  const sortedYears = Array.from(byYear.keys()).sort((a, b) => b - a);
  return sortedYears.map((year) => {
    const bucket = byYear.get(year);
    const monthKeys = Array.from(bucket.months.keys()).sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));

    const groups = monthKeys.map((ym) => {
      const mBucket = bucket.months.get(ym);
      const sortedItems = [...mBucket.items].sort(compareTimelineItemsDesc);
      return {
        key: ym,
        kind: /** @type {"month"} */ ("month"),
        year,
        month: mBucket.month,
        label: formatMonthFromIso(ym),
        items: sortedItems,
      };
    });

    if (bucket.yearOnly.length > 0) {
      const sortedYearOnly = [...bucket.yearOnly].sort(
        (a, b) => (b.reading.id ?? 0) - (a.reading.id ?? 0)
      );
      groups.push({
        key: `${year}-year`,
        kind: /** @type {"yearOnly"} */ ("yearOnly"),
        year,
        month: null,
        label: t("Celý rok", "Whole year"),
        items: sortedYearOnly,
      });
    }

    const finishedCount = groups.reduce((sum, g) => sum + g.items.length, 0);
    return {
      year,
      label: String(year),
      finishedCount,
      groups,
    };
  });
}

/**
 * Rozdělí položky pro konkrétní kalendářní měsíc na:
 * - `byDay`: mapa `"YYYY-MM-DD"` → položky (výhradně pro `date_precision === "day"`),
 * - `monthOnly`: pole položek s `date_precision === "month"` v daném měsíci.
 * Položky s `date_precision === "year"` do měsíčního kalendáře nepatří a jsou vynechány.
 * @param {{ book?: any; reading: any }[]} items
 * @param {number} year
 * @param {number} month1Based
 * @returns {{ byDay: Record<string, { book?: any; reading: any }[]>; monthOnly: { book?: any; reading: any }[] }}
 */
export function partitionMonthCalendarItems(items, year, month1Based) {
  if (
    !Array.isArray(items) ||
    !Number.isInteger(year) ||
    !Number.isInteger(month1Based) ||
    month1Based < 1 ||
    month1Based > 12
  ) {
    return { byDay: {}, monthOnly: [] };
  }

  const targetYm = `${String(year).padStart(4, "0")}-${String(month1Based).padStart(2, "0")}`;
  /** @type {Record<string, any[]>} */
  const byDay = {};
  /** @type {any[]} */
  const monthOnly = [];

  for (const item of items) {
    if (!isValidFinishedItem(item)) continue;
    const iso = item.reading.finished_on;
    if (!iso.startsWith(targetYm)) continue;

    const precision = getPrecision(item.reading);
    if (precision === "day") {
      if (!byDay[iso]) byDay[iso] = [];
      byDay[iso].push(item);
    } else if (precision === "month") {
      monthOnly.push(item);
    }
  }

  for (const iso of Object.keys(byDay)) {
    byDay[iso].sort((a, b) => (b.reading.id ?? 0) - (a.reading.id ?? 0));
  }
  monthOnly.sort((a, b) => (b.reading.id ?? 0) - (a.reading.id ?? 0));

  return { byDay, monthOnly };
}

/**
 * Rozšířené statistiky „Rok v knihách“: měsíční počty (1..12), top autoři, top žánry,
 * nejdelší a nejkratší kniha a průměrná rychlost čtení (stran/den).
 * @param {{ book?: any; reading: any }[]} items
 * @param {number | null} year
 */
export function computeExtendedYearStats(items, year) {
  const allYears = year === null || year === undefined;
  const targetYear = allYears ? null : Number.isInteger(year) ? year : null;
  const monthlyCounts = Array(12).fill(0);

  if ((!allYears && targetYear === null) || !Array.isArray(items)) {
    return {
      monthlyCounts,
      topAuthors: [],
      topGenres: [],
      longestBook: null,
      shortestBook: null,
      avgPagesPerDay: null,
    };
  }

  const authorCounts = new Map();
  const genreCounts = new Map();
  let longestBook = null;
  let shortestBook = null;
  let totalSpeedPages = 0;
  let totalSpeedDays = 0;

  for (const item of items) {
    if (!isValidFinishedItem(item)) continue;
    const iso = item.reading.finished_on;
    const itemYear = Number(iso.slice(0, 4));
    if (targetYear !== null && itemYear !== targetYear) continue;

    const precision = getPrecision(item.reading);
    if (precision !== "year") {
      const m = Number(iso.slice(5, 7));
      if (m >= 1 && m <= 12) monthlyCounts[m - 1] += 1;
    }

    const book = item.book || {};
    if (Array.isArray(book.authors)) {
      for (const a of book.authors) {
        const clean = String(a || "").trim();
        if (clean) authorCounts.set(clean, (authorCounts.get(clean) ?? 0) + 1);
      }
    }
    if (Array.isArray(book.genres)) {
      for (const g of book.genres) {
        const clean = String(g || "").trim();
        if (clean) genreCounts.set(clean, (genreCounts.get(clean) ?? 0) + 1);
      }
    }

    const pages = typeof book.pages === "number" && Number.isFinite(book.pages) ? Math.trunc(book.pages) : 0;
    if (pages > 0) {
      if (!longestBook || pages > longestBook.pages) {
        longestBook = { id: book.id, title: book.title || "", pages };
      }
      if (!shortestBook || pages < shortestBook.pages) {
        shortestBook = { id: book.id, title: book.title || "", pages };
      }

      if (precision === "day" && typeof item.reading.started_on === "string" && item.reading.started_on.length >= 10) {
        const startMs = Date.parse(`${item.reading.started_on.slice(0, 10)}T00:00:00Z`);
        const endMs = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
          const days = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
          totalSpeedPages += pages;
          totalSpeedDays += days;
        }
      }
    }
  }

  const sortMap = (map, max) =>
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "cs"))
      .slice(0, max)
      .map(([name, count]) => ({ name, count }));

  return {
    monthlyCounts,
    topAuthors: sortMap(authorCounts, 3),
    topGenres: sortMap(genreCounts, 5),
    longestBook,
    shortestBook: shortestBook && longestBook && shortestBook.id === longestBook.id ? null : shortestBook,
    avgPagesPerDay: totalSpeedDays > 0 ? Math.round((totalSpeedPages / totalSpeedDays) * 10) / 10 : null,
  };
}

/**
 * Předložka „z“ nebo „ze“ podle toho, jak se číslo čte („ze čtyř“, „z pěti“, „ze sta“).
 * @param {number} n
 * @returns {"z" | "ze"}
 */
export function prepositionZ(n) {
  let lead = Math.trunc(Math.abs(n));
  while (lead >= 1000) lead = Math.trunc(lead / 1000);
  if (lead >= 100) lead = Math.trunc(lead / 100) === 1 ? 100 : Math.trunc(lead / 100);
  else if (lead >= 20) lead = Math.trunc(lead / 10);
  return [2, 3, 4, 6, 7, 12, 13, 14, 16, 17, 100].includes(lead) ? "ze" : "z";
}

/**
 * Popisky pod čísly ročních statistik.
 * @param {ReturnType<typeof computeYearStats>} stats
 * @param {string} periodLabel text pro případ, že se žádná kniha neopakuje
 */
export function yearStatsLabels(stats, periodLabel) {
  const { finishedCount, uniqueBooksCount, booksWithPagesCount, ratedCount } = stats;
  const different = plural(
    uniqueBooksCount,
    "různá kniha",
    "různé knihy",
    "různých knih",
    "title",
    "titles"
  );
  return {
    finished: uniqueBooksCount !== finishedCount ? `${uniqueBooksCount} ${different}` : periodLabel,
    pages:
      finishedCount === 0
        ? "—"
        : booksWithPagesCount < finishedCount
        ? t(
            `u ${booksWithPagesCount} ${prepositionZ(finishedCount)} ${finishedCount} ${finishedCount === 1 ? "knihy" : "knih"}`,
            `from ${booksWithPagesCount} of ${finishedCount} ${finishedCount === 1 ? "book" : "books"}`
          )
        : t("ze všech knih", "all books"),
    rating:
      ratedCount > 0
        ? t(`${ratedCount} hodnocení`, `${ratedCount} ${ratedCount === 1 ? "rating" : "ratings"}`)
        : t("bez hodnocení", "no ratings"),
  };
}
