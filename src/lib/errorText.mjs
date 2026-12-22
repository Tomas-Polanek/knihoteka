import { isNetworkLikeError } from "./offlineCache.mjs";

export const NETWORK_ERROR_TEXT =
  "Nepodařilo se spojit se serverem. Zkontroluj připojení a zkus to znovu.";

/**
 * Text chyby pro uživatele: výpadek sítě česky, chyba databáze jako `fallback` s kódem,
 * vlastní české hlášky aplikace beze změny.
 * @param {unknown} error
 * @param {string} fallback
 * @returns {string}
 */
export function errorText(error, fallback) {
  if (isNetworkLikeError(error)) return NETWORK_ERROR_TEXT;
  const { code, message } = /** @type {any} */ (error) ?? {};
  if (typeof code === "string" && code) return `${fallback} (${code})`;
  return error instanceof Error && message ? message : fallback;
}
