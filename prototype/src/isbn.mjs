// Práce s ISBN: normalizace, validace kontrolní číslice, převod ISBN-10 <-> ISBN-13.
// Potřebné pro ruční zadání i pro skenování čárového kódu (EAN-13 na knize = ISBN-13).

/** Odstraní pomlčky, mezery a prefix „ISBN“; X převede na velké. */
export function normalizeIsbn(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/^\s*ISBN(-1[03])?:?\s*/i, '').replace(/[\s-]/g, '').toUpperCase();
}

export function isValidIsbn10(isbn) {
  if (!/^\d{9}[\dX]$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (isbn[i] === 'X' ? 10 : Number(isbn[i])) * (10 - i);
  return sum % 11 === 0;
}

export function isValidIsbn13(isbn) {
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
  return sum % 10 === 0;
}

export function isbn10to13(isbn10) {
  const core = '978' + isbn10.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
  return core + ((10 - (sum % 10)) % 10);
}

export function isbn13to10(isbn13) {
  if (!isbn13.startsWith('978')) return null; // 979-… nemá ISBN-10 ekvivalent
  const core = isbn13.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(core[i]) * (10 - i);
  const check = (11 - (sum % 11)) % 11;
  return core + (check === 10 ? 'X' : String(check));
}

/**
 * Přijme libovolný zápis ISBN-10/13 a vrátí kanonické ISBN-13, nebo null při neplatném vstupu.
 * Kanonické ISBN-13 se používá jako klíč vydání v DB (unikátní na uživatele).
 */
export function toIsbn13(raw) {
  const s = normalizeIsbn(raw);
  if (isValidIsbn13(s)) return s;
  if (isValidIsbn10(s)) return isbn10to13(s);
  return null;
}

/** České ISBN mají skupinový prefix 80 (978-80-…, dříve 80-…). Sdílený s Slovenskem. */
export function isCzechOrSlovakIsbn(isbn13) {
  return typeof isbn13 === 'string' && isbn13.startsWith('97880');
}
