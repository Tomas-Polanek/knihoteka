export const OFFLINE_LIBRARY_CACHE_KEY = "knihoteka_cached_library";
export const OFFLINE_READINGS_CACHE_KEY = "knihoteka_cached_readings";
export const OFFLINE_TIMELINE_CACHE_KEY = "knihoteka_cached_timeline";
export const OFFLINE_BANNER_TEXT = "Offline režim — zobrazena uložená data";

const ALL_OFFLINE_CACHE_KEYS = [
  OFFLINE_LIBRARY_CACHE_KEY,
  OFFLINE_READINGS_CACHE_KEY,
  OFFLINE_TIMELINE_CACHE_KEY,
];

const CACHE_ENVELOPE_VERSION = 1;

/**
 * Zapíše data do offline cache v `storage` svázaná s konkrétním `userId`.
 * Bezpečně ignoruje chyby úložiště (např. QuotaExceededError).
 * @param {{ setItem: (k: string, v: string) => void } | null | undefined} storage
 * @param {string} key
 * @param {string | null | undefined} userId
 * @param {unknown} data
 * @returns {boolean}
 */
export function writeOfflineCache(storage, key, userId, data) {
  if (!storage || typeof storage.setItem !== "function") return false;
  if (typeof key !== "string" || !key) return false;
  if (typeof userId !== "string" || !userId.trim()) return false;

  try {
    const payload = JSON.stringify({
      v: CACHE_ENVELOPE_VERSION,
      userId,
      savedAt: new Date().toISOString(),
      data,
    });
    storage.setItem(key, payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Přečte data z offline cache a striktně ověří shodu `expectedUserId`.
 * Chrání proti křížové kontaminaci mezi účty a proti poškozenému JSONu.
 * @template T
 * @param {{ getItem: (k: string) => string | null } | null | undefined} storage
 * @param {string} key
 * @param {string | null | undefined} expectedUserId
 * @returns {T | null}
 */
export function readOfflineCache(storage, key, expectedUserId) {
  if (!storage || typeof storage.getItem !== "function") return null;
  if (typeof key !== "string" || !key) return null;
  if (typeof expectedUserId !== "string" || !expectedUserId.trim()) return null;

  try {
    const raw = storage.getItem(key);
    if (typeof raw !== "string" || !raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    if (parsed.v !== CACHE_ENVELOPE_VERSION) return null;
    if (typeof parsed.userId !== "string" || parsed.userId !== expectedUserId) {
      return null;
    }
    if (!("data" in parsed)) return null;
    return /** @type {T} */ (parsed.data);
  } catch {
    return null;
  }
}

/**
 * Odstraní všechny offline cache klíče Knihotéky z `storage`.
 * @param {{ removeItem: (k: string) => void } | null | undefined} storage
 */
export function clearOfflineCaches(storage) {
  if (!storage || typeof storage.removeItem !== "function") return;
  for (const key of ALL_OFFLINE_CACHE_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }
}

const NETWORK_ERROR_PATTERNS = [
  "failed to fetch",
  "networkerror",
  "network request failed",
  "load failed",
  "fetch failed",
  "econnrefused",
  "enotfound",
  "enetunreach",
  "err_internet_disconnected",
  "err_network",
  "the internet connection appears to be offline",
  "offline",
];

/**
 * Určí, zda chyba vypadá jako výpadek sítě (offline / fetch failure).
 * @param {unknown} error
 * @returns {boolean}
 */
export function isNetworkLikeError(error) {
  if (!error) return false;
  if (typeof error === "string") {
    const lower = error.toLowerCase();
    return NETWORK_ERROR_PATTERNS.some((p) => lower.includes(p));
  }
  if (typeof error !== "object") return false;

  const errObj = /** @type {{ name?: unknown; message?: unknown; code?: unknown; cause?: unknown }} */ (
    error
  );
  const msg = typeof errObj.message === "string" ? errObj.message.toLowerCase() : "";
  const code = typeof errObj.code === "string" ? errObj.code.toLowerCase() : "";
  const combined = `${msg} ${code}`;

  if (NETWORK_ERROR_PATTERNS.some((p) => combined.includes(p))) {
    return true;
  }

  if (errObj.cause) {
    return isNetworkLikeError(errObj.cause);
  }

  return false;
}
