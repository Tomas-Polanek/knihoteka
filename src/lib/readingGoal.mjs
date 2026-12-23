import { plural, t } from "./i18n.mjs";

const books = (n) => `${n} ${plural(n, "knihu", "knihy", "knih", "book", "books")}`;

/**
 * Jak na tom uživatel je s ročním cílem.
 * @param {{ target: number; finished: number; year: number; todayIso: string }} input
 * @returns {{ pct: number; done: boolean; text: string }}
 */
export function goalProgress({ target, finished, year, todayIso }) {
  const pct = Math.min(100, Math.round((finished / target) * 100));
  if (finished >= target) {
    const extra = finished - target;
    const text =
      extra > 0
        ? t(`Splněno, navíc ${books(extra)}`, `Done, plus ${books(extra)} extra`)
        : t("Splněno", "Done");
    return { pct, done: true, text };
  }
  const left = target - finished;
  const [y, m, d] = todayIso.split("-").map(Number);
  if (year < y) {
    const missing = plural(left, "chyběla 1 kniha", `chyběly ${left} knihy`, `chybělo ${left} knih`, "1 book", `${left} books`);
    return { pct, done: false, text: t(`Nesplněno, do cíle ${missing}`, `Missed by ${missing}`) };
  }
  if (year > y) return { pct, done: false, text: t(
    "Rok ještě nezačal",
    "The year hasn’t started yet"
  ) };

  const day = (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000;
  const days = (Date.UTC(y + 1, 0, 0) - Date.UTC(y, 0, 0)) / 86400000;
  const diff = finished - Math.floor((target * day) / days);
  const pace =
    diff > 0
      ? t(`O ${books(diff)} napřed`, `${books(diff)} ahead`)
      : diff < 0
      ? t(`O ${books(-diff)} pozadu`, `${books(-diff)} behind`)
      : t("Přesně podle plánu", "Right on track");
  return { pct, done: false, text: t(
    `${pace}, do konce roku přečíst ještě ${books(left)}`,
    `${pace}, ${books(left)} to go this year`
  ) };
}

/** Cíl z textu v políčku: celé číslo 1–1000, jinak `null`. */
export function parseGoal(text) {
  const n = /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
  return n >= 1 && n <= 1000 ? n : null;
}
