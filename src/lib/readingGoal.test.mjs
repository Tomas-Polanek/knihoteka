import test from "node:test";
import assert from "node:assert/strict";
import { goalProgress, parseGoal } from "./readingGoal.mjs";

const text = (finished, todayIso, year = 2026, target = 20) =>
  goalProgress({ target, finished, year, todayIso }).text;

test("goalProgress porovná dočtené knihy s tím, kolik jich má být k dnešku", () => {
  assert.equal(text(10, "2026-07-02"), "Přesně podle plánu, do konce roku přečíst ještě 10 knih");
  assert.equal(text(12, "2026-07-02"), "O 2 knihy napřed, do konce roku přečíst ještě 8 knih");
  assert.equal(text(18, "2026-12-23"), "O 1 knihu pozadu, do konce roku přečíst ještě 2 knihy");
  assert.equal(text(0, "2026-01-01"), "Přesně podle plánu, do konce roku přečíst ještě 20 knih");
  // Přestupný rok má 366 dní, poslední den se rovná celému cíli.
  assert.equal(text(19, "2028-12-31", 2028), "O 1 knihu pozadu, do konce roku přečíst ještě 1 knihu");
});

test("goalProgress: splněno, minulý a budoucí rok", () => {
  assert.deepEqual(goalProgress({ target: 20, finished: 23, year: 2026, todayIso: "2026-12-23" }), {
    pct: 100, done: true, text: "Splněno, navíc 3 knihy",
  });
  assert.equal(text(20, "2026-12-23"), "Splněno");
  assert.equal(text(19, "2027-01-01"), "Nesplněno, do cíle chyběla 1 kniha");
  assert.equal(text(17, "2027-01-01"), "Nesplněno, do cíle chyběly 3 knihy");
  assert.equal(text(5, "2027-01-01"), "Nesplněno, do cíle chybělo 15 knih");
  assert.equal(text(0, "2026-12-23", 2027), "Rok ještě nezačal");
});

test("parseGoal vezme jen celé číslo 1 až 1000", () => {
  assert.deepEqual(["20", " 7 ", "0", "1001", "-5", "2.5", "", "abc"].map(parseGoal), [20, 7, null, null, null, null, null, null]);
});
