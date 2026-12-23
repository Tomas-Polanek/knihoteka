/**
 * Vrátí ID uživatele z přihlášení uloženého v zařízení, i když vypršel přístupový token.
 * Bez signálu ho Supabase neobnoví a hlásí `session = null`, uložené přihlášení ale nechá.
 * Při skutečném odhlášení ho smaže. Slouží jen k zobrazení uložených dat, práva hlídá server.
 * @param {{ getItem: (k: string) => string | null } | null | undefined} storage
 * @param {string} storageKey
 * @returns {string | null}
 */
export function readStoredUserId(storage, storageKey) {
  return readStoredUser(storage, storageKey)?.id ?? null;
}

/**
 * Totéž i s e-mailem, podle kterého jde poznat jiný účet.
 * @param {{ getItem: (k: string) => string | null } | null | undefined} storage
 * @param {string} storageKey
 * @returns {{ id: string; email: string } | null}
 */
export function readStoredUser(storage, storageKey) {
  try {
    const session = JSON.parse(storage?.getItem(storageKey) ?? "null");
    const { id, email } = (session?.refresh_token && session.user) || {};
    return typeof id === "string" && id ? { id, email: String(email ?? "").toLowerCase() } : null;
  } catch {
    return null;
  }
}
