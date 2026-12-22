import test from "node:test";
import assert from "node:assert/strict";
import { languageLabel, languageOptions, normalizeLanguage, pickLanguage } from "./bookLanguage.mjs";

test("normalizeLanguage sjednotí zápisy z katalogů", () => {
  for (const raw of ["cs", "Czech", "cze", "ces", "cs-CZ", " CZE ", "čeština"]) {
    assert.equal(normalizeLanguage(raw), "cze", raw);
  }
  assert.equal(normalizeLanguage("en"), "eng");
  assert.equal(normalizeLanguage("German"), "ger");
  assert.equal(normalizeLanguage("slk"), "slo");
  assert.equal(normalizeLanguage("hrv"), "hrv");
});

test("normalizeLanguage nechá neznámý jazyk jako null, nikdy z něj neudělá češtinu", () => {
  for (const raw of [null, undefined, "", "  ", "und", "mul", "xx", "neznámý jazyk", 5]) {
    assert.equal(normalizeLanguage(raw), null, String(raw));
  }
});

test("pickLanguage vezme jazyk z výsledku hledání", () => {
  assert.equal(pickLanguage(["en"]), "eng");
  assert.equal(pickLanguage(["Slovak"]), "slo");
  assert.equal(pickLanguage(["eng", "ger", "cze"]), "cze");
  assert.equal(pickLanguage(["und", "fre"]), "fre");
  assert.equal(pickLanguage([]), null);
  assert.equal(pickLanguage(undefined), null);
});

test("výběr jazyka má prázdnou volbu a neztratí uložený kód mimo seznam", () => {
  assert.deepEqual(languageOptions(null)[0], { value: "", label: "Neuvedeno" });
  assert.ok(!languageOptions("cze").some((o) => o.label === "cze"));
  assert.ok(languageOptions("hrv").some((o) => o.value === "hrv"));
  assert.equal(languageLabel("cs"), "čeština");
  assert.equal(languageLabel("hrv"), "hrv");
  assert.equal(languageLabel(null), "Neuvedeno");
});
