import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDateForPrecision,
  computeBookReadingStats,
  computeProgressPct,
  formatMonthFromIso,
  formatReadingDateCzech,
  isValidIsoDate,
  mapReadingDbError,
  normalizeReadingPayload,
  resolveHasStartedOn,
  shouldClearWantToRead,
  sortReadingsForDetail,
  syncProgressFromPages,
  syncProgressFromPct,
  bumpProgress,
} from "./readingLogic.mjs";

test("formatReadingDateCzech formátuje přesnost day, month i year", () => {
  assert.equal(formatReadingDateCzech("2024-06-15", "day"), "15. června 2024");
  assert.equal(formatReadingDateCzech("2024-06-15", "month"), "červen 2024");
  assert.equal(formatReadingDateCzech("2024-06-15", "year"), "2024");
  assert.equal(formatReadingDateCzech("2026-11-28"), "28. listopadu 2026");
  assert.equal(formatReadingDateCzech(null, "day"), "");
  assert.equal(formatReadingDateCzech("", "month"), "");
  assert.equal(formatReadingDateCzech("neplatne", "day"), "neplatne");
});

test("formatMonthFromIso převádí YYYY-MM i YYYY-MM-DD na český měsíc s rokem", () => {
  assert.equal(formatMonthFromIso("2024-06"), "červen 2024");
  assert.equal(formatMonthFromIso("2026-01-19"), "leden 2026");
  assert.equal(formatMonthFromIso("2026-13"), "2026-13");
});

test("isValidIsoDate odmítne neexistující kalendářní data", () => {
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2026-04-31"), false);
  assert.equal(isValidIsoDate("2026-11-28"), true);
  assert.equal(isValidIsoDate("28.11.2026"), false);
});

test("buildDateForPrecision ořezává budoucí měsíc v aktuálním roce", () => {
  assert.equal(
    buildDateForPrecision("day", { dayIso: "2026-05-12", todayIso: "2026-11-28" }),
    "2026-05-12"
  );
  assert.equal(
    buildDateForPrecision("month", { year: 2026, month: 12, todayIso: "2026-06-15" }),
    "2026-06-01"
  );
  assert.equal(
    buildDateForPrecision("month", { year: 2024, month: 12, todayIso: "2026-06-15" }),
    "2024-12-01"
  );
  assert.equal(
    buildDateForPrecision("year", { year: 2021, month: 8, todayIso: "2026-06-15" }),
    "2021-01-01"
  );
});

test("syncProgressFromPages a syncProgressFromPct fungují obousměrně se známým počtem stran", () => {
  assert.deepEqual(syncProgressFromPages(132, 263), {
    progress_pages: 132,
    progress_pct: 50,
  });
  assert.deepEqual(syncProgressFromPages("400", 300), {
    progress_pages: 400,
    progress_pct: 100,
  });
  assert.deepEqual(syncProgressFromPages("", 300), {
    progress_pages: null,
    progress_pct: null,
  });

  assert.deepEqual(syncProgressFromPct(25, 400), {
    progress_pages: 100,
    progress_pct: 25,
  });
  assert.deepEqual(syncProgressFromPct(150, 300), {
    progress_pages: 300,
    progress_pct: 150,
  });
  assert.deepEqual(syncProgressFromPct("", 400), {
    progress_pages: null,
    progress_pct: null,
  });
});

test("syncProgressFromPages a syncProgressFromPct zachovávají nezávislé pole bez známého počtu stran", () => {
  assert.deepEqual(syncProgressFromPages(80, null), {
    progress_pages: 80,
    progress_pct: undefined,
  });
  assert.deepEqual(syncProgressFromPct(65, null), {
    progress_pages: undefined,
    progress_pct: 65,
  });
});

test("normalizeReadingPayload validuje stavy, finished_on a vynulování pro reading/abandoned", () => {
  const readingRes = normalizeReadingPayload(
    {
      book_id: 1,
      status: "reading",
      started_on: "2026-11-01",
      finished_on: "2026-11-10",
      date_precision: "month",
      progress_pages: "120",
      place: "  Kindle  ",
      rating: null,
      note: "  Napínavé  ",
    },
    { bookPages: 240, todayIso: "2026-11-28" }
  );
  assert.equal(readingRes.ok, true);
  if (readingRes.ok) {
    assert.equal(readingRes.payload.finished_on, null);
    assert.equal(readingRes.payload.date_precision, "day");
    assert.equal(readingRes.payload.progress_pages, 120);
    assert.equal(readingRes.payload.progress_pct, 50);
    assert.equal(readingRes.payload.place, "Kindle");
    assert.equal(readingRes.payload.note, "Napínavé");
  }

  const abandonedRes = normalizeReadingPayload(
    {
      book_id: 1,
      status: "abandoned",
      started_on: "2026-11-01",
      finished_on: "2026-11-15",
      progress_pct: 30,
    },
    { bookPages: 200, todayIso: "2026-11-28" }
  );
  assert.equal(abandonedRes.ok, true);
  if (abandonedRes.ok) {
    assert.equal(abandonedRes.payload.finished_on, null);
    assert.equal(abandonedRes.payload.progress_pages, 60);
    assert.equal(abandonedRes.payload.progress_pct, 30);
  }

  const missingFinished = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-01",
      finished_on: "",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(missingFinished.ok, false);
});

test("normalizeReadingPayload řeší finished_on >= started_on pro day, month i year", () => {
  const dayErr = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-15",
      finished_on: "2026-11-10",
      date_precision: "day",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(dayErr.ok, false);

  // Stejný měsíc s přesností month: 2026-11-01 se posune na started_on 2026-11-15 kvůli DB checku
  const sameMonthOk = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-15",
      finished_on: "2026-11-01",
      date_precision: "month",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(sameMonthOk.ok, true);
  if (sameMonthOk.ok) {
    assert.equal(sameMonthOk.payload.finished_on, "2026-11-15");
    assert.equal(sameMonthOk.payload.date_precision, "month");
    assert.equal(sameMonthOk.payload.progress_pct, 100);
  }

  const earlierMonthErr = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-15",
      finished_on: "2026-10-01",
      date_precision: "month",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(earlierMonthErr.ok, false);

  // Stejný rok s přesností year: 2026-01-01 se posune na started_on 2026-11-15
  const sameYearOk = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-15",
      finished_on: "2026-01-01",
      date_precision: "year",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(sameYearOk.ok, true);
  if (sameYearOk.ok) {
    assert.equal(sameYearOk.payload.finished_on, "2026-11-15");
    assert.equal(sameYearOk.payload.date_precision, "year");
  }

  const earlierYearErr = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-15",
      finished_on: "2025-01-01",
      date_precision: "year",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(earlierYearErr.ok, false);

  // Budoucí den ve stejném měsíci/roce jako todayIso se ořízne na todayIso (nikdy budoucí datum v DB)
  const sameMonthFutureDay = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-11-15",
      finished_on: "2026-11-30",
      date_precision: "month",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(sameMonthFutureDay.ok, true);
  if (sameMonthFutureDay.ok) {
    assert.equal(sameMonthFutureDay.payload.finished_on, "2026-11-28");
  }

  const sameYearFutureDay = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: null,
      finished_on: "2026-12-31",
      date_precision: "year",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(sameYearFutureDay.ok, true);
  if (sameYearFutureDay.ok) {
    assert.equal(sameYearFutureDay.payload.finished_on, "2026-11-28");
  }

  // Minulý měsíc téhož roku zůstává beze změny
  const pastMonthOk = normalizeReadingPayload(
    {
      book_id: 1,
      status: "finished",
      started_on: "2026-05-10",
      finished_on: "2026-05-20",
      date_precision: "month",
    },
    { todayIso: "2026-11-28" }
  );
  assert.equal(pastMonthOk.ok, true);
  if (pastMonthOk.ok) {
    assert.equal(pastMonthOk.payload.finished_on, "2026-05-20");
  }
});

test("normalizeReadingPayload chrání před druhým aktivním čtením, budoucností a chybnými rozsahy", () => {
  const secondActive = normalizeReadingPayload(
    { book_id: 1, status: "reading" },
    { hasOtherActiveReading: true, todayIso: "2026-11-28" }
  );
  assert.equal(secondActive.ok, false);
  if (!secondActive.ok) {
    assert.match(secondActive.error, /rozečtenou/i);
  }

  const futureStart = normalizeReadingPayload(
    { book_id: 1, status: "reading", started_on: "2026-12-01" },
    { todayIso: "2026-11-28" }
  );
  assert.equal(futureStart.ok, false);

  const tooManyPages = normalizeReadingPayload(
    { book_id: 1, status: "reading", progress_pages: 350 },
    { bookPages: 300, todayIso: "2026-11-28" }
  );
  assert.equal(tooManyPages.ok, false);

  const badPct = normalizeReadingPayload(
    { book_id: 1, status: "reading", progress_pct: 150 },
    { todayIso: "2026-11-28" }
  );
  assert.equal(badPct.ok, false);
  if (!badPct.ok) {
    assert.equal(badPct.error, "Procento přečtení musí být celé číslo od 0 do 100.");
  }

  const badRating = normalizeReadingPayload(
    { book_id: 1, status: "finished", finished_on: "2026-11-20", rating: 11 },
    { todayIso: "2026-11-28" }
  );
  assert.equal(badRating.ok, false);
});

test("sortReadingsForDetail a computeBookReadingStats řadí aktivní čtení první a ctí date_precision", () => {
  const readings = [
    {
      id: 1,
      status: "finished",
      started_on: "2020-01-01",
      finished_on: "2020-01-10",
      date_precision: "year",
      rating: 8,
      created_at: "2020-01-10T10:00:00Z",
    },
    {
      id: 2,
      status: "finished",
      started_on: "2024-06-01",
      finished_on: "2024-06-15",
      date_precision: "month",
      rating: 10,
      created_at: "2024-06-15T10:00:00Z",
    },
    {
      id: 3,
      status: "reading",
      started_on: "2026-11-01",
      finished_on: null,
      date_precision: "day",
      rating: null,
      created_at: "2026-11-01T10:00:00Z",
    },
  ];
  const sorted = sortReadingsForDetail(readings);
  assert.deepEqual(
    sorted.map((r) => r.id),
    [3, 2, 1]
  );

  const stats = computeBookReadingStats(readings);
  assert.equal(stats.finishedCount, 2);
  assert.equal(stats.activeReading?.id, 3);
  assert.deepEqual(stats.firstFinished, { finished_on: "2020-01-10", date_precision: "year" });
  assert.deepEqual(stats.lastFinished, { finished_on: "2024-06-15", date_precision: "month" });
  assert.equal(stats.avgRating, 9);
});

test("mapReadingDbError převádí reálné PostgreSQL kódy a názvy constraintů do češtiny", () => {
  assert.match(
    mapReadingDbError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "readings_one_active_uq"',
    }),
    /rozečtenou/i
  );
  assert.match(
    mapReadingDbError({
      code: "23514",
      message: 'new row for relation "readings" violates check constraint "readings_check"',
    }),
    /začátku čtení/i
  );
  assert.match(
    mapReadingDbError({
      code: "23514",
      message: 'new row for relation "readings" violates check constraint "readings_check1"',
    }),
    /datum dočtení/i
  );
  assert.match(
    mapReadingDbError({
      code: "23514",
      message: 'new row for relation "readings" violates check constraint "readings_rating_check"',
    }),
    /povoleném rozsahu/i
  );
  // Zachovaná podpora pro explicitně pojmenované constrainty / slovní varianty
  assert.match(
    mapReadingDbError({ code: "23514", message: "violates check finished_on >= started_on" }),
    /začátku čtení/i
  );
  assert.match(
    mapReadingDbError({ code: "23514", message: "violates check status <> 'finished'" }),
    /datum dočtení/i
  );
});

test("shouldClearWantToRead: úprava starého čtení nechá knihu v Chci číst", () => {
  assert.equal(shouldClearWantToRead("finished", "finished"), false);
  assert.equal(shouldClearWantToRead("reading", "reading"), false);
  assert.equal(shouldClearWantToRead("reading", null), true);
  assert.equal(shouldClearWantToRead("finished", null), true);
  assert.equal(shouldClearWantToRead("finished", "reading"), true);
  assert.equal(shouldClearWantToRead("abandoned", null), false);
  assert.equal(shouldClearWantToRead("abandoned", "reading"), false);
});

test("computeProgressPct počítá ze stran a uložené procento bere jen bez nich", () => {
  assert.equal(computeProgressPct({ progress_pages: 100, progress_pct: 50 }, 400), 25);
  assert.equal(computeProgressPct({ progress_pages: 300, progress_pct: 75 }, 200), 100);
  assert.equal(computeProgressPct({ progress_pages: 100, progress_pct: 50 }, null), 50);
  assert.equal(computeProgressPct({ progress_pages: null, progress_pct: 30 }, 400), 30);
  assert.equal(computeProgressPct({ progress_pages: null, progress_pct: null }, 400), null);
});

test("datum začátku je u nového dočteného čtení vypnuté a jinak se řídí stavem", () => {
  const fresh = { choice: null, editing: null };
  assert.equal(resolveHasStartedOn({ ...fresh, status: "finished" }), false);
  assert.equal(resolveHasStartedOn({ ...fresh, status: "reading" }), true);
  assert.equal(resolveHasStartedOn({ ...fresh, status: "abandoned" }), true);
  assert.equal(resolveHasStartedOn({ choice: true, editing: null, status: "finished" }), true);
  assert.equal(resolveHasStartedOn({ choice: false, editing: null, status: "reading" }), false);
  const stored = { started_on: "2026-01-02" };
  assert.equal(resolveHasStartedOn({ choice: null, editing: stored, status: "finished" }), true);
  assert.equal(
    resolveHasStartedOn({ choice: null, editing: { started_on: null }, status: "reading" }),
    false
  );
});

test("bumpProgress posouvá strany nebo procenta a nepřeteče knihu", () => {
  const p = (progress_pages, progress_pct = null) => ({ progress_pages, progress_pct });
  assert.deepEqual(bumpProgress({ pages: 200 }, p(null), 10), p(10, 5));
  assert.deepEqual(bumpProgress({ pages: 200 }, p(195, 98), 10), p(200, 100));
  assert.deepEqual(bumpProgress({ pages: 200 }, p(null, 50), 10), p(110, 55));
  assert.deepEqual(bumpProgress({ pages: null }, p(30), 25), p(55, null));
  assert.deepEqual(bumpProgress({ pages: null }, p(null, 40), 5), p(null, 45));
  assert.deepEqual(bumpProgress({ pages: 300, format: "audio" }, p(null, 97), 5), p(null, 100));
  assert.deepEqual(bumpProgress({ pages: 300, format: "audio" }, p(30, 10), 10), p(40, 13));
});
