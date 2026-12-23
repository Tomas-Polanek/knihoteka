import { t } from "./i18n.mjs";

/**
 * Jazyky ve výběru. Ukládá se ISO 639-2/B, katalogy ale vrací i „cs“ nebo „Czech“.
 * Anglický název je vždy poslední.
 */
const LANGUAGES = [
  ["cze", "čeština", "cs", "ces", "czech"],
  ["slo", "slovenština", "sk", "slk", "slovak"],
  ["eng", "angličtina", "en", "english"],
  ["ger", "němčina", "de", "deu", "german"],
  ["fre", "francouzština", "fr", "fra", "french"],
  ["spa", "španělština", "es", "spanish"],
  ["ita", "italština", "it", "italian"],
  ["pol", "polština", "pl", "polish"],
  ["rus", "ruština", "ru", "russian"],
  ["ukr", "ukrajinština", "uk", "ukrainian"],
  ["hun", "maďarština", "hu", "hungarian"],
  ["dut", "nizozemština", "nl", "nld", "dutch"],
  ["por", "portugalština", "pt", "portuguese"],
  ["swe", "švédština", "sv", "swedish"],
  ["nor", "norština", "no", "nb", "nob", "norwegian"],
  ["dan", "dánština", "da", "danish"],
  ["fin", "finština", "fi", "finnish"],
  ["lat", "latina", "la", "latin"],
  ["jpn", "japonština", "ja", "japanese"],
  ["chi", "čínština", "zh", "zho", "chinese"],
];

const CODE_BY_ALIAS = new Map(
  LANGUAGES.flatMap(([code, label, ...aliases]) =>
    [code, label, ...aliases].map((alias) => [alias, code])
  )
);
const BY_CODE = new Map(LANGUAGES.map((row) => [row[0], row]));

function labelOf(row) {
  const en = row.at(-1);
  return t(row[1], en[0].toUpperCase() + en.slice(1));
}
// Kódy pro „neurčeno“, „více jazyků“, „neuvedeno“ a „bez jazykového obsahu“.
const UNKNOWN_CODES = new Set(["und", "mul", "mis", "zxx"]);

/**
 * Převede zápis jazyka na kód ISO 639-2/B. `null` znamená neznámý jazyk.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeLanguage(raw) {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  // „pt-BR“ → „pt“
  const known = CODE_BY_ALIAS.get(value) ?? CODE_BY_ALIAS.get(value.split(/[-_]/)[0]);
  if (known) return known;
  return /^[a-z]{3}$/.test(value) && !UNKNOWN_CODES.has(value) ? value : null;
}

/**
 * Jazyk nalezené knihy. Open Library vrací jazyky všech vydání, čeština má proto přednost.
 * @param {unknown} languages
 * @returns {string | null}
 */
export function pickLanguage(languages) {
  if (!Array.isArray(languages)) return null;
  const codes = languages.map(normalizeLanguage).filter(Boolean);
  return codes.includes("cze") ? "cze" : codes[0] ?? null;
}

/**
 * @param {string | null | undefined} raw
 * @returns {string}
 */
export function languageLabel(raw) {
  const code = normalizeLanguage(raw);
  const row = code && BY_CODE.get(code);
  return (row && labelOf(row)) || code || raw || t("Neuvedeno", "Not specified");
}

/**
 * Možnosti výběru. Uložený jazyk mimo seznam v nich zůstane, aby ho úprava knihy nesmazala.
 * @param {string | null} current
 * @returns {{ value: string; label: string }[]}
 */
export function languageOptions(current) {
  const options = [
    { value: "", label: t("Neuvedeno", "Not specified") },
    ...LANGUAGES.map((row) => ({ value: row[0], label: labelOf(row) })),
  ];
  if (current && !BY_CODE.has(current)) {
    options.push({ value: current, label: current });
  }
  return options;
}
