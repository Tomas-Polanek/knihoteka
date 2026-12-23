import { t } from "./i18n.mjs";
import { isNetworkLikeError } from "./offlineCache.mjs";

export const NETWORK_ERROR_TEXT =
  "Nepodařilo se spojit se serverem. Zkontroluj připojení a zkus to znovu.";

/**
 * Text chyby pro uživatele: výpadek sítě srozumitelně, chyba databáze jako `fallback` s kódem,
 * vlastní hlášky aplikace beze změny.
 * @param {unknown} error
 * @param {string} fallback
 * @returns {string}
 */
export function errorText(error, fallback) {
  if (isNetworkLikeError(error)) {
    return t(NETWORK_ERROR_TEXT, "Couldn’t reach the server. Check your connection and try again.");
  }
  const { code, message } = /** @type {any} */ (error) ?? {};
  if (typeof code === "string" && code) return `${fallback} (${code})`;
  return error instanceof Error && message ? message : fallback;
}
