import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTimelineItems,
  computeYearStats,
  getAvailableYears,
  groupTimelineByYearAndMonth,
  partitionMonthCalendarItems,
  prepositionZ,
  yearStatsLabels,
} from "./timelineStats.mjs";

function makeBook(id, overrides = {}) {
  return {
    id,
    user_id: "u-1",
    source: "knihovny",
    ol_work_key: null,
    ol_edition_key: null,
    isbn13: null,
    cnb: null,
    title: `Kniha ${id}`,
    authors: [`Autor ${id}`],
    translator: null,
    publisher: null,
    publish_year: 2020,
    pages: 300,
    language: "cs",
    format: "print",
    genres: [],
    description: null,
    cover_url: null,
    series: null,
    series_index: null,
    want_to_read: false,
    note: null,
    created_at: "2025-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeReading(id, bookId, overrides = {}) {
  return {
    id,
    user_id: "u-1",
    book_id: bookId,
    status: "finished",
    started_on: null,
    finished_on: "2026-11-10",
    date_precision: "day",
    progress_pages: 300,
    progress_pct: 100,
    place: "Doma",
    rating: 8,
    note: null,
    created_at: "2026-11-10T10:00:00Z",
    ...overrides,
  };
}

test("buildTimelineItems filtruje pouze platná dočtení spárovaná s knihou a řadí sestupně", () => {
  const books = [makeBook(1, { pages: 240 }), makeBook(2, { pages: 410 })];
  const readings = [
    makeReading(10, 1, { finished_on: "2026-05-01", date_precision: "month" }),
    makeReading(11, 1, { finished_on: "2026-05-01", date_precision: "day" }),
    makeReading(12, 2, { finished_on: "2026-11-15", date_precision: "day" }),
    makeReading(13, 2, { status: "reading", finished_on: null }),
    makeReading(14, 2, { status: "abandoned", finished_on: "2026-11-20" }),
    makeReading(15, 2, { status: "finished", finished_on: "2026-02-30" }),
    makeReading(16, 999, { status: "finished", finished_on: "2026-11-01" }),
  ];

  const items = buildTimelineItems(books, readings);
  assert.deepEqual(
    items.map((x) => x.reading.id),
    [12, 11, 10]
  );
  assert.equal(items[0].book.id, 2);
});

test("getAvailableYears vrací unikátní roky sestupně a ignoruje neplatná nebo nedočtená čtení", () => {
  const books = [makeBook(1), makeBook(2)];
  const items = [
    { book: books[0], reading: makeReading(1, 1, { finished_on: "2024-03-10" }) },
    { book: books[1], reading: makeReading(2, 2, { finished_on: "2026-11-01" }) },
    { book: books[0], reading: makeReading(3, 1, { finished_on: "2026-01-01", date_precision: "year" }) },
    { book: books[0], reading: makeReading(4, 1, { status: "reading", finished_on: "2027-01-01" }) },
    { book: books[0], reading: makeReading(5, 1, { finished_on: "neplatne" }) },
  ];

  assert.deepEqual(getAvailableYears(items), [2026, 2024]);
  assert.deepEqual(getAvailableYears([]), []);
});

test("computeYearStats spočítá konkrétní rok, všechny roky (null), re-ready, chybějící strany i průměr", () => {
  const b1 = makeBook(1, { pages: 200 });
  const b2 = makeBook(2, { pages: null });
  const b3 = makeBook(3, { pages: 350 });

  const items = buildTimelineItems(
    [b1, b2, b3],
    [
      makeReading(1, 1, { finished_on: "2026-03-10", rating: 9 }),
      makeReading(2, 1, { finished_on: "2026-10-05", rating: 8 }), // re-read stejné knihy v 2026
      makeReading(3, 2, { finished_on: "2026-07-01", date_precision: "month", rating: 7 }),
      makeReading(4, 3, { finished_on: "2025-12-24", rating: null }),
    ]
  );

  const stats2026 = computeYearStats(items, 2026);
  assert.deepEqual(stats2026, {
    year: 2026,
    finishedCount: 3,
    uniqueBooksCount: 2,
    totalPages: 400,
    booksWithPagesCount: 2,
    averageRating: 8,
    ratedCount: 3,
  });

  const stats2025 = computeYearStats(items, 2025);
  assert.deepEqual(stats2025, {
    year: 2025,
    finishedCount: 1,
    uniqueBooksCount: 1,
    totalPages: 350,
    booksWithPagesCount: 1,
    averageRating: null,
    ratedCount: 0,
  });

  const statsAll = computeYearStats(items, null);
  assert.deepEqual(statsAll, {
    year: null,
    finishedCount: 4,
    uniqueBooksCount: 3,
    totalPages: 750,
    booksWithPagesCount: 3,
    averageRating: 8,
    ratedCount: 3,
  });

  const statsEmpty = computeYearStats(items, 2020);
  assert.deepEqual(statsEmpty, {
    year: 2020,
    finishedCount: 0,
    uniqueBooksCount: 0,
    totalPages: 0,
    booksWithPagesCount: 0,
    averageRating: null,
    ratedCount: 0,
  });
});

test("computeYearStats nezapočítá knihu s neceločíselným pages < 1 do booksWithPagesCount", () => {
  const books = [
    makeBook(1, { pages: 0.5 }),
    makeBook(2, { pages: 100.8 }),
  ];
  const items = buildTimelineItems(books, [
    makeReading(1, 1, { finished_on: "2026-04-01", rating: 8 }),
  ]);

  const halfPageStats = computeYearStats(items, 2026);
  assert.equal(halfPageStats.totalPages, 0);
  assert.equal(halfPageStats.booksWithPagesCount, 0);

  const mixedItems = buildTimelineItems(books, [
    makeReading(1, 1, { finished_on: "2026-04-01", rating: 8 }),
    makeReading(2, 2, { finished_on: "2026-04-02", rating: 9 }),
  ]);
  const mixedStats = computeYearStats(mixedItems, 2026);
  assert.equal(mixedStats.totalPages, 100);
  assert.equal(mixedStats.booksWithPagesCount, 1);
});

test("computeYearStats zaokrouhluje průměr hodnocení na jedno desetinné místo", () => {
  const books = [makeBook(1), makeBook(2), makeBook(3)];
  const items = buildTimelineItems(books, [
    makeReading(1, 1, { finished_on: "2026-01-10", rating: 10 }),
    makeReading(2, 2, { finished_on: "2026-02-10", rating: 8 }),
    makeReading(3, 3, { finished_on: "2026-03-10", rating: 9 }),
  ]);
  assert.equal(computeYearStats(items, 2026).averageRating, 9);

  const itemsRounded = buildTimelineItems(books, [
    makeReading(1, 1, { finished_on: "2026-01-10", rating: 10 }),
    makeReading(2, 2, { finished_on: "2026-02-10", rating: 9 }),
    makeReading(3, 3, { finished_on: "2026-03-10", rating: 9 }),
  ]);
  assert.equal(computeYearStats(itemsRounded, 2026).averageRating, 9.3);
});

test("groupTimelineByYearAndMonth respektuje date_precision a neřadí year do ledna", () => {
  const books = [makeBook(1), makeBook(2), makeBook(3), makeBook(4)];
  const items = buildTimelineItems(books, [
    makeReading(1, 1, { finished_on: "2025-01-01", date_precision: "year" }),
    makeReading(2, 2, { finished_on: "2025-01-15", date_precision: "day" }),
    makeReading(3, 3, { finished_on: "2025-06-01", date_precision: "month" }),
    makeReading(4, 4, { finished_on: "2026-11-20", date_precision: "day" }),
  ]);

  const grouped = groupTimelineByYearAndMonth(items);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].year, 2026);
  assert.equal(grouped[0].finishedCount, 1);
  assert.equal(grouped[0].groups[0].key, "2026-11");
  assert.equal(grouped[0].groups[0].label, "listopad 2026");

  const y2025 = grouped[1];
  assert.equal(y2025.year, 2025);
  assert.equal(y2025.finishedCount, 3);
  assert.deepEqual(
    y2025.groups.map((g) => ({ key: g.key, kind: g.kind, label: g.label, ids: g.items.map((i) => i.reading.id) })),
    [
      { key: "2025-06", kind: "month", label: "červen 2025", ids: [3] },
      { key: "2025-01", kind: "month", label: "leden 2025", ids: [2] },
      { key: "2025-year", kind: "yearOnly", label: "Celý rok", ids: [1] },
    ]
  );
});

test("partitionMonthCalendarItems odděluje byDay (day), monthOnly (month) a vynechává year", () => {
  const books = [makeBook(1), makeBook(2), makeBook(3), makeBook(4), makeBook(5)];
  const items = buildTimelineItems(books, [
    makeReading(10, 1, { finished_on: "2026-01-12", date_precision: "day" }),
    makeReading(11, 2, { finished_on: "2026-01-12", date_precision: "day" }),
    makeReading(12, 3, { finished_on: "2026-01-01", date_precision: "month" }),
    makeReading(13, 4, { finished_on: "2026-01-01", date_precision: "year" }),
    makeReading(14, 5, { finished_on: "2026-02-01", date_precision: "month" }),
  ]);

  const jan = partitionMonthCalendarItems(items, 2026, 1);
  assert.deepEqual(Object.keys(jan.byDay), ["2026-01-12"]);
  assert.deepEqual(
    jan.byDay["2026-01-12"].map((x) => x.reading.id),
    [11, 10]
  );
  assert.deepEqual(
    jan.monthOnly.map((x) => x.reading.id),
    [12]
  );

  // Neplatný měsíc vrátí prázdné rozdělení
  assert.deepEqual(partitionMonthCalendarItems(items, 2026, 13), {
    byDay: {},
    monthOnly: [],
  });
});

test("prepositionZ se řídí tím, jak se číslo čte", () => {
  for (const n of [2, 3, 4, 6, 7, 12, 14, 16, 17, 20, 34, 67, 100, 150, 200, 2026]) {
    assert.equal(prepositionZ(n), "ze", String(n));
  }
  for (const n of [1, 5, 8, 9, 10, 11, 15, 18, 19, 50, 58, 85, 99, 500, 1000]) {
    assert.equal(prepositionZ(n), "z", String(n));
  }
});

test("yearStatsLabels skloňuje popisky statistik", () => {
  const labels = (finishedCount, uniqueBooksCount, booksWithPagesCount, ratedCount) =>
    yearStatsLabels(
      { finishedCount, uniqueBooksCount, booksWithPagesCount, ratedCount },
      "v roce 2026"
    );
  assert.deepEqual(labels(4, 1, 3, 2), {
    finished: "1 různá kniha",
    pages: "u 3 ze 4 knih",
    rating: "2 hodnocení",
  });
  assert.equal(labels(5, 3, 5, 0).finished, "3 různé knihy");
  assert.equal(labels(9, 7, 2, 0).finished, "7 různých knih");
  assert.equal(labels(9, 7, 2, 0).pages, "u 2 z 9 knih");
  assert.equal(labels(1, 1, 0, 0).pages, "u 0 z 1 knihy");
  assert.deepEqual(labels(0, 0, 0, 0), {
    finished: "v roce 2026",
    pages: "—",
    rating: "bez hodnocení",
  });
});
