import test from "node:test";
import assert from "node:assert/strict";
import { accentTextOnLight, contrastRatio, textOnAccent, tintedLightBackground } from "./accentText.mjs";

const ACCENTS = [
  "#2f4590", "#007aff", "#af52de", "#ff2d55", "#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#30b0c7",
];

test("žlutý akcent je jako text ve světlém režimu nečitelný, odstín pro text ne", () => {
  assert.ok(contrastRatio("#ffcc00", "#ffffff") < 2);
  assert.ok(contrastRatio(accentTextOnLight("#ffcc00"), "#ffffff") >= 4.5);
});

test("každý akcent má odstín textu s kontrastem aspoň 4,5 i na zabarveném štítku", () => {
  for (const accent of ACCENTS) {
    const ratio = contrastRatio(accentTextOnLight(accent), tintedLightBackground(accent));
    assert.ok(ratio >= 4.5, `${accent}: ${ratio.toFixed(2)}`);
  }
});

test("text na tlačítku je čitelný na každém akcentu", () => {
  for (const accent of [...ACCENTS, "#ffc04d"]) {
    assert.ok(contrastRatio(textOnAccent(accent), accent) >= 3, accent);
  }
  assert.equal(textOnAccent("#ffcc00"), "#141d45");
});

test("dost tmavý akcent se nemění", () => {
  assert.equal(accentTextOnLight("#003366"), "#003366");
});
