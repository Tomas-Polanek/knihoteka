/** Nejhorší pozadí světlého režimu: podklad stránky pod štítkem zabarveným akcentem. */
const LIGHT_BG = [0xf3, 0xf5, 0xfa];
const TINT = 0.2;
const MIN_CONTRAST = 4.5;

function parseHex(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA, hexB) {
  const [hi, lo] = [luminance(parseHex(hexA)), luminance(parseHex(hexB))].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

export function tintedLightBackground(accentHex) {
  const accent = parseHex(accentHex);
  return toHex(LIGHT_BG.map((v, i) => v * (1 - TINT) + accent[i] * TINT));
}

/** Barva textu na tlačítku v barvě akcentu: bílá, na světlých odstínech inkoustová. */
export function textOnAccent(accentHex) {
  return contrastRatio(accentHex, "#ffffff") >= 3 ? "#ffffff" : "#141d45";
}

/**
 * Nejsvětlejší odstín akcentu, který je jako text ve světlém režimu čitelný (WCAG AA).
 * @param {string} accentHex
 * @returns {string}
 */
export function accentTextOnLight(accentHex) {
  const accent = parseHex(accentHex);
  const background = tintedLightBackground(accentHex);
  for (let keep = 100; keep > 0; keep--) {
    const shade = toHex(accent.map((v) => (v * keep) / 100));
    if (contrastRatio(shade, background) >= MIN_CONTRAST) return shade;
  }
  return "#000000";
}
