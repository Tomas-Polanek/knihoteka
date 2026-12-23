import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateLibraryBooks,
  filterAndSortLibraryBooks,
  booksOnList,
  extractAllTags,
  getSeriesBooks,
  listSeries,
  summarizeSeries,
  matchesBookSearch,
} from "./libraryLogic.mjs";

const sampleBooks = [
  {
    id: 1,
    title: "Saturnin",
    authors: ["Zdeněk Jirotka"],
    translator: null,
    isbn13: "9788024606835",
    publish_year: 2008,
    pages: 263,
    genres: ["Humor", "Česká klasika"],
    series: null,
    series_index: null,
    want_to_read: false,
    created_at: "2026-10-01T10:00:00Z",
  },
  {
    id: 2,
    title: "Čas opovržení",
    authors: ["Andrzej Sapkowski"],
    translator: "Stanislav Komárek",
    isbn13: "9788074770432",
    publish_year: 2014,
    pages: 344,
    genres: ["Fantasy"],
    series: "Zaklínač",
    series_index: 2,
    want_to_read: false,
    created_at: "2026-10-10T10:00:00Z",
  },
  {
    id: 3,
    title: "Krev elfů",
    authors: ["Andrzej Sapkowski"],
    translator: "Stanislav Komárek",
    isbn13: "9788074770425",
    publish_year: 2013,
    pages: 312,
    genres: ["Fantasy"],
    series: "Zaklínač",
    series_index: 1,
    want_to_read: false,
    created_at: "2026-10-05T10:00:00Z",
  },
  {
    id: 4,
    title: "Žítkovské bohyně",
    authors: ["Kateřina Tučková"],
    translator: null,
    isbn13: "9788072945283",
    publish_year: null,
    pages: null,
    genres: ["Román"],
    series: null,
    series_index: null,
    want_to_read: true,
    created_at: "2026-11-01T10:00:00Z",
  },
  {
    id: 5,
    title: "Duna",
    authors: ["Frank Herbert"],
    translator: "Karel Blažek",
    isbn13: "9788025725894",
    publish_year: 2019,
    pages: 592,
    genres: ["Sci-fi"],
    series: "Duna",
    series_index: 1,
    want_to_read: false,
    created_at: "2026-11-15T10:00:00Z",
  },
];

const sampleReadings = [
  // Saturnin: 2x finished (průměr 9.5)
  {
    id: 10,
    book_id: 1,
    status: "finished",
    started_on: "2023-01-01",
    finished_on: "2023-01-20",
    date_precision: "day",
    progress_pages: 263,
    progress_pct: 100,
    rating: 9,
    created_at: "2023-01-20T10:00:00Z",
  },
  {
    id: 11,
    book_id: 1,
    status: "finished",
    started_on: "2025-05-01",
    finished_on: "2025-05-12",
    date_precision: "day",
    progress_pages: 263,
    progress_pct: 100,
    rating: 10,
    created_at: "2025-05-12T10:00:00Z",
  },
  // Čas opovržení: dříve odloženo, pak dočteno -> není is_abandoned!
  {
    id: 12,
    book_id: 2,
    status: "abandoned",
    started_on: "2024-01-01",
    finished_on: null,
    date_precision: "day",
    progress_pages: 50,
    progress_pct: 15,
    rating: null,
    created_at: "2024-01-10T10:00:00Z",
  },
  {
    id: 13,
    book_id: 2,
    status: "finished",
    started_on: "2026-02-01",
    finished_on: "2026-02-20",
    date_precision: "day",
    progress_pages: 344,
    progress_pct: 100,
    rating: 8,
    created_at: "2026-02-20T10:00:00Z",
  },
  // Krev elfů: dříve dočteno, pak znovu rozečteno a odloženo -> je is_abandoned, last_finished jen z finished
  {
    id: 14,
    book_id: 3,
    status: "finished",
    started_on: "2024-03-01",
    finished_on: "2024-03-18",
    date_precision: "day",
    progress_pages: 312,
    progress_pct: 100,
    rating: 8,
    created_at: "2024-03-18T10:00:00Z",
  },
  {
    id: 15,
    book_id: 3,
    status: "abandoned",
    started_on: "2026-08-01",
    finished_on: null,
    date_precision: "day",
    progress_pages: 90,
    progress_pct: 29,
    rating: 6,
    created_at: "2026-08-10T10:00:00Z",
  },
  // Duna: aktivní čtení bez uloženého progress_pct (dopočítá se z progress_pages / pages)
  {
    id: 16,
    book_id: 5,
    status: "reading",
    started_on: "2026-11-16",
    finished_on: null,
    date_precision: "day",
    progress_pages: 296,
    progress_pct: null,
    rating: null,
    created_at: "2026-11-16T10:00:00Z",
  },
];

test("aggregateLibraryBooks počítá is_reading, is_abandoned, last_finished, avg_rating a current_pct", () => {
  const aggregated = aggregateLibraryBooks(sampleBooks, sampleReadings);
  const byId = new Map(aggregated.map((b) => [b.id, b.summary]));

  assert.equal(byId.get(1).finished_count, 2);
  assert.equal(byId.get(1).last_finished, "2025-05-12");
  assert.equal(byId.get(1).avg_rating, 9.5);
  assert.equal(byId.get(1).is_abandoned, false);

  // Odloženo a později dočteno => is_abandoned je false
  assert.equal(byId.get(2).abandoned_count, 1);
  assert.equal(byId.get(2).finished_count, 1);
  assert.equal(byId.get(2).is_abandoned, false);

  // Dočteno a pak znovu odloženo => is_abandoned je true, avg_rating bere všechna hodnocení (8 a 6 => 7)
  assert.equal(byId.get(3).is_abandoned, true);
  assert.equal(byId.get(3).last_finished, "2024-03-18");
  assert.equal(byId.get(3).avg_rating, 7);

  // Duna: aktivní čtení s dopočtem procent (296 / 592 = 50 %)
  assert.equal(byId.get(5).is_reading, true);
  assert.equal(byId.get(5).current_page, 296);
  assert.equal(byId.get(5).current_pct, 50);
});

test("matchesBookSearch najde knihu podle názvu, autora, série, překladatele i ISBN s pomlčkami", () => {
  assert.equal(matchesBookSearch(sampleBooks[0], "jirotka"), true);
  assert.equal(matchesBookSearch(sampleBooks[1], "zaklínač"), true);
  assert.equal(matchesBookSearch(sampleBooks[1], "komárek"), true);
  assert.equal(matchesBookSearch(sampleBooks[0], "978-80-246-0683-5"), true);
  assert.equal(matchesBookSearch(sampleBooks[0], "9788024606835"), true);
  assert.equal(matchesBookSearch(sampleBooks[0], "neexistující"), false);
});

test("matchesBookSearch podporuje české vyhledávání s diakritikou i bez diakritiky", () => {
  const capekBook = {
    id: 99,
    title: "Válka s Mloky",
    authors: ["Karel Čapek"],
    translator: null,
    isbn13: "9788000000015",
    genres: ["Česká próza"],
    series: "Klasická edice",
  };

  assert.equal(matchesBookSearch(capekBook, "čapek"), true);
  assert.equal(matchesBookSearch(capekBook, "capek"), true);
  assert.equal(matchesBookSearch(capekBook, "valka"), true);
  assert.equal(matchesBookSearch(capekBook, "VÁLKA"), true);
  assert.equal(matchesBookSearch(capekBook, "ceska proza"), true);
  assert.equal(matchesBookSearch(capekBook, "klasicka"), true);
  assert.equal(matchesBookSearch(sampleBooks[1], "zaklinac"), true);
  assert.equal(matchesBookSearch(sampleBooks[1], "cas opovrzeni"), true);
  assert.equal(matchesBookSearch(sampleBooks[1], "komarek"), true);
  assert.equal(matchesBookSearch(sampleBooks[3], "tuckova"), true);
  assert.equal(matchesBookSearch(sampleBooks[3], "zitkovske"), true);
});

test("filterAndSortLibraryBooks podporuje všech 5 filtrů", () => {
  const aggregated = aggregateLibraryBooks(sampleBooks, sampleReadings);

  assert.equal(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "newest" }).length,
    5
  );
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "reading", search: "", sort: "newest" }).map((b) => b.id),
    [5]
  );
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "finished", search: "", sort: "title" }).map((b) => b.id),
    [2, 3, 1]
  );
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "abandoned", search: "", sort: "newest" }).map((b) => b.id),
    [3]
  );
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "want", search: "", sort: "newest" }).map((b) => b.id),
    [4]
  );
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "want", filter: "all", search: "", sort: "newest" }).map((b) => b.id),
    [4]
  );
});

test("filterAndSortLibraryBooks podporuje všech 7 řazení s null na konci a českou kolací", () => {
  const aggregated = aggregateLibraryBooks(sampleBooks, sampleReadings);

  // newest
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "newest" }).map((b) => b.id),
    [5, 4, 2, 3, 1]
  );

  // lastFinished (knihy bez last_finished až na konci podle created_at desc)
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "lastFinished" }).map((b) => b.id),
    [2, 1, 3, 5, 4]
  );

  // rating (9.5, 8, 7, null, null)
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "rating" }).map((b) => b.id),
    [1, 2, 3, 5, 4]
  );

  // finishedCount (2, 1, 1, 0, 0; při shodě last_finished desc)
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "finishedCount" }).map((b) => b.id),
    [1, 2, 3, 5, 4]
  );

  // title (česká kolace: Č po C, Ž po Z)
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "title" }).map((b) => b.title),
    ["Čas opovržení", "Duna", "Krev elfů", "Saturnin", "Žítkovské bohyně"]
  );

  // year (null na konci)
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "year" }).map((b) => b.id),
    [5, 2, 3, 1, 4]
  );

  // pages (null na konci)
  assert.deepEqual(
    filterAndSortLibraryBooks(aggregated, { mode: "library", filter: "all", search: "", sort: "pages" }).map((b) => b.id),
    [5, 2, 3, 1, 4]
  );
});

test("getSeriesBooks vrátí díly série seřazené podle series_index, roku a názvu", () => {
  const extra = [
    ...sampleBooks,
    {
      id: 6,
      title: "Křest ohněm",
      series: " zaklínač ",
      series_index: 3,
      publish_year: 2015,
    },
    {
      id: 7,
      title: "Bouřková sezóna",
      series: "Zaklínač",
      series_index: null,
      publish_year: 2014,
    },
  ];

  const series = getSeriesBooks(extra, extra[1]);
  assert.deepEqual(
    series.map((b) => b.id),
    [3, 2, 6, 7]
  );
  assert.deepEqual(getSeriesBooks(extra, sampleBooks[0]), []);

  // Bezpečné parsování číselných řetězců (numeric(6, 2) z pg / PGlite)
  const stringIndexed = [
    { id: 10, title: "Desátý díl", series: "Sága", series_index: "10.50", publish_year: 2020 },
    { id: 11, title: "Druhý díl", series: "Sága", series_index: "2.00", publish_year: 2018 },
    { id: 12, title: "Bez čísla", series: "Sága", series_index: "", publish_year: 2019 },
  ];
  assert.deepEqual(
    getSeriesBooks(stringIndexed, stringIndexed[0]).map((b) => b.id),
    [11, 10, 12]
  );
});

test("aggregateLibraryBooks počítá procenta ze stran, i když je uložené procento staré", () => {
  const book = { id: 1, title: "Kniha", pages: 400 };
  const active = { id: 1, book_id: 1, status: "reading", progress_pages: 100, progress_pct: 50 };
  assert.equal(aggregateLibraryBooks([book], [active])[0].summary.current_pct, 25);
  assert.equal(
    aggregateLibraryBooks([{ ...book, pages: null }], [active])[0].summary.current_pct,
    50
  );
});

test("štítky v Chci číst jsou jen z knih na tom seznamu", () => {
  const books = [
    { id: 1, want_to_read: true, tags: ["Na dovolenou"] },
    { id: 2, want_to_read: false, tags: ["Oblíbené", "Na dovolenou"] },
  ];
  assert.deepEqual(extractAllTags(booksOnList(books, "want")), [{ tag: "Na dovolenou", count: 1 }]);
  assert.equal(extractAllTags(booksOnList(books, "library")).length, 2);
});

const part = (index, status = null, extra = {}) => ({
  id: extra.id ?? Math.round((index ?? 0) * 10) + 1,
  title: `Díl ${index}`,
  series: "Zaklínač",
  series_index: index,
  summary: {
    is_reading: status === "reading",
    finished_count: status === "finished" ? 1 : 0,
    is_abandoned: status === "abandoned",
  },
  ...extra,
});
const outline = (books) => {
  const s = summarizeSeries(books);
  return [s.finished, s.total, s.reading?.series_index ?? null, s.next?.series_index ?? null, s.missing];
};

test("summarizeSeries najde díl na řadě i ten, který v knihovně chybí", () => {
  assert.deepEqual(outline([part(2), part(1, "finished"), part(3)]), [1, 3, null, 2, null]);
  assert.deepEqual(outline([part(1, "finished"), part(2, "reading"), part(3)]), [1, 3, 2, 3, null]);
  assert.deepEqual(outline([part(1, "finished"), part(3)]), [1, 2, null, null, 2]);
  assert.deepEqual(outline([part(1), part(2, "finished"), part(3)]), [1, 3, null, 3, null]);
  assert.deepEqual(outline([part(1), part(2, "finished")]), [1, 2, null, 1, null]);
  assert.deepEqual(outline([part(1, "finished"), part(2, "finished")]), [2, 2, null, null, null]);
  assert.deepEqual(outline([part(2)]), [0, 1, null, null, 1]);
  assert.deepEqual(outline([part(1, "finished"), part(1.5), part(2)]), [1, 3, null, 1.5, null]);
  assert.deepEqual(outline([part(1, "finished"), part(2, "abandoned"), part(3)]), [1, 3, null, 3, null]);
  assert.deepEqual(outline([part(null), part(null, "finished", { id: 9, title: "A" })]), [1, 2, null, null, null]);
});

test("summarizeSeries počítá dvě vydání téhož dílu jednou", () => {
  assert.deepEqual(outline([part(1, "finished"), part(1, null, { id: 99, format: "audio" }), part(2)]), [1, 2, null, 2, null]);
});

test("listSeries řadí rozečtené před nezačaté a dočtené, bez ohledu na velikost písmen", () => {
  const s = listSeries([
    part(1, "finished", { series: "Hotová" }),
    part(1, null, { series: "Nezačatá" }),
    part(1, "finished", { series: "Rozečtená" }),
    part(2, null, { series: "rozečtená " }),
    part(1, null, { series: null }),
  ]);
  assert.deepEqual(s.map((x) => [x.name, x.total]), [["Rozečtená", 2], ["Nezačatá", 1], ["Hotová", 1]]);
});
