const books = (n) => `${n} ${n === 1 ? "knihu" : n >= 2 && n <= 4 ? "knihy" : "knih"}`;

/**
 * Jak na tom uživatel je s ročním cílem.
 * @param {{ target: number; finished: number; year: number; todayIso: string }} input
 * @returns {{ pct: number; done: boolean; text: string }}
 */
export function goalProgress({ target, finished, year, todayIso }) {
  const pct = Math.min(100, Math.round((finished / target) * 100));
  if (finished >= target) {
    const extra = finished - target;
    return { pct, done: true, text: extra > 0 ? `Splněno, navíc ${books(extra)}` : "Splněno" };
  }
  const left = target - finished;
  const [y, m, d] = todayIso.split("-").map(Number);
  if (year < y) return { pct, done: false, text: `Nesplněno, do cíle ${left === 1 ? "chyběla 1 kniha" : left <= 4 ? `chyběly ${left} knihy` : `chybělo ${left} knih`}` };
  if (year > y) return { pct, done: false, text: "Rok ještě nezačal" };

  const day = (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000;
  const days = (Date.UTC(y + 1, 0, 0) - Date.UTC(y, 0, 0)) / 86400000;
  const diff = finished - Math.floor((target * day) / days);
  const pace =
    diff > 0 ? `O ${books(diff)} napřed` : diff < 0 ? `O ${books(-diff)} pozadu` : "Přesně podle plánu";
  return { pct, done: false, text: `${pace}, do konce roku přečíst ještě ${books(left)}` };
}

/** Cíl z textu v políčku: celé číslo 1–1000, jinak `null`. */
export function parseGoal(text) {
  const n = /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
  return n >= 1 && n <= 1000 ? n : null;
}
