import test from "node:test";
import assert from "node:assert/strict";
import { searchOutcome, sourceLabel } from "./searchOutcome.mjs";

const down = { knihovny: "timeout", apple: "timeout", openLibrary: "timeout" };

test("výpadek všech katalogů není „kniha nenalezena“", () => {
  assert.equal(searchOutcome({ results: [], errors: down }).kind, "failed");
  assert.equal(searchOutcome({ results: [], errors: { ...down, google: "429" } }).kind, "failed");
});

test("bez výsledku rozliší úplnou a částečnou odpověď katalogů", () => {
  assert.equal(searchOutcome({ results: [], errors: {} }).kind, "notFound");
  assert.deepEqual(searchOutcome({ results: [], errors: { openLibrary: "503" } }), {
    kind: "partial",
    failedSources: "Open Library",
  });
});

test("nalezené knihy mají přednost a zdroje se píšou jménem", () => {
  assert.deepEqual(searchOutcome({ results: [{}], errors: { knihovny: "x", google: "y" } }), {
    kind: "found",
    failedSources: "Knihovny.cz, Google Books",
  });
  assert.equal(sourceLabel("manual"), "Ruční zadání");
});
