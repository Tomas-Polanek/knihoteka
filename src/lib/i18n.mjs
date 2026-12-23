/**
 * Texty rozhraní česky a anglicky. Oba stojí vždy vedle sebe: `t("Uložit", "Save")`.
 * Vyhodnocují se při každém vykreslení, proto nepatří do konstant na úrovni modulu.
 */

/** Čeština je výchozí. Server vykresluje vždy česky, uložená volba se použije až v prohlížeči. */
let lang = "cs";
const listeners = new Set();

export function getLang() {
  return lang;
}

export function setLang(next) {
  if (next === lang) return;
  lang = next;
  for (const fn of listeners) fn();
}

export function subscribeLang(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(cs, en) {
  return lang === "en" ? en : cs;
}

/** Tvar slova podle počtu, bez čísla: 1 kniha, 2 knihy, 5 knih / 1 book, 2 books. */
export function plural(n, csOne, csFew, csMany, enOne, enOther) {
  if (n === 1) return t(csOne, enOne);
  return t(n >= 2 && n <= 4 ? csFew : csMany, enOther);
}

export function formatNumber(n) {
  return n.toLocaleString(t("cs-CZ", "en-GB"));
}

/** Desetinné číslo tak, jak je, jen s čárkou nebo tečkou. */
export function formatDecimal(n) {
  return String(n).replace(".", t(",", "."));
}

export function formatPercent(n) {
  return t(`${n} %`, `${n}%`);
}

/** Zkratky dnů od pondělí, týden tak začíná v obou jazycích. */
export function weekdays() {
  return t(
    ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"],
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  );
}
