export const CACHE_VERSION = "v1";
export const SHELL_CACHE_NAME = `knihoteka-shell-${CACHE_VERSION}`;
export const HTML_CACHE_NAME = `knihoteka-html-${CACHE_VERSION}`;
export const STATIC_CACHE_NAME = `knihoteka-static-${CACHE_VERSION}`;
export const COVER_CACHE_NAME = `knihoteka-covers-${CACHE_VERSION}`;

export const ACTIVE_CACHE_NAMES = [
  SHELL_CACHE_NAME,
  HTML_CACHE_NAME,
  STATIC_CACHE_NAME,
  COVER_CACHE_NAME,
];

export const RUNTIME_CLEAR_CACHE_NAMES = [HTML_CACHE_NAME, COVER_CACHE_NAME];

export const SHELL_ASSETS = [
  "/",
  "/manifest.json",
  "/icon.svg",
  "/squircle.svg",
  "/apple-touch-icon.png",
  "/icon-maskable-512.png",
];

export const ALLOWED_COVER_HOSTS = [
  "books.google.com",
  "covers.openlibrary.org",
  "assets.hardcover.app",
];

export const FORBIDDEN_PATH_PREFIXES = [
  "/auth/v1/",
  "/rest/v1/",
  "/functions/v1/",
  "/realtime/v1/",
  "/graphql/v1/",
  "/storage/v1/object/authenticated/",
  "/storage/v1/object/sign/",
];

export const FORBIDDEN_QUERY_PARAMS = [
  "access_token",
  "refresh_token",
  "apikey",
  "token",
  "code",
];

const STATIC_SHELL_SET = new Set(SHELL_ASSETS.filter((p) => p !== "/"));
const FORBIDDEN_QUERY_PARAM_SET = new Set(FORBIDDEN_QUERY_PARAMS.map((p) => p.toLowerCase()));
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|svg|gif|avif|ico)$/i;

function normalizePathname(pathname) {
  return String(pathname || "/").replace(/\/{2,}/g, "/");
}

function safeDecodeOnce(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

function hasPathTraversal(pathname) {
  let current = String(pathname || "");
  for (let i = 0; i < 5; i += 1) {
    if (/%2e/i.test(current)) {
      return true;
    }
    const segments = current.split(/[\\/]/);
    for (const seg of segments) {
      if (seg === ".." || seg.startsWith("..;")) {
        return true;
      }
    }
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch {
      break;
    }
  }
  if (/%2e/i.test(current)) {
    return true;
  }
  const segments = current.split(/[\\/]/);
  for (const seg of segments) {
    if (seg === ".." || seg.startsWith("..;")) {
      return true;
    }
  }
  return false;
}

function getHeaderValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") {
    return headers.get(name);
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return typeof v === "string" ? v : String(v);
    }
  }
  return null;
}

function hasHeader(headers, name) {
  if (!headers) return false;
  if (typeof headers.get === "function") {
    const val = headers.get(name);
    return val !== null && val !== undefined && String(val).trim() !== "";
  }
  const target = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === target) {
      const val = headers[key];
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        return true;
      }
    }
  }
  return false;
}

function matchesPrefix(pathname, prefix) {
  const cleanPrefix = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  return pathname === cleanPrefix || pathname.startsWith(prefix);
}

/**
 * Vrátí `true`, pokud požadavek NESMÍ být nikdy cachován ani obsloužen z cache (`network-only`).
 * @param {{
 *   url: string;
 *   method?: string;
 *   headers?: Headers | Record<string, string> | null;
 *   appOrigin?: string;
 * }} req
 * @returns {boolean}
 */
export function isForbiddenCacheRequest(req) {
  if (!req || typeof req.url !== "string" || !req.url) return true;
  const method = (req.method ?? "GET").toUpperCase();
  if (method !== "GET") return true;

  let parsed;
  try {
    parsed = new URL(req.url, req.appOrigin ?? "https://knihoteka.local");
  } catch {
    return true;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return true;
  }

  if (hasHeader(req.headers, "authorization") || hasHeader(req.headers, "apikey")) {
    return true;
  }

  if (hasPathTraversal(parsed.pathname)) {
    return true;
  }

  const appOrigin = req.appOrigin
    ? new URL(req.appOrigin).origin
    : parsed.origin;

  const lowerPath = normalizePathname(parsed.pathname).toLowerCase();
  const decodedLowerPath = normalizePathname(safeDecodeOnce(parsed.pathname)).toLowerCase();

  if (
    parsed.origin === appOrigin &&
    (matchesPrefix(lowerPath, "/api/") || matchesPrefix(decodedLowerPath, "/api/"))
  ) {
    return true;
  }

  // Adresa z kartičky nese za `#` přihlašovací údaje a s požadavkem by se uložila i s nimi.
  if (
    parsed.origin === appOrigin &&
    (matchesPrefix(lowerPath, "/darek/") || matchesPrefix(decodedLowerPath, "/darek/"))
  ) {
    return true;
  }

  if (
    parsed.origin === appOrigin &&
    (lowerPath === "/sw.js" || decodedLowerPath === "/sw.js")
  ) {
    return true;
  }

  for (const prefix of FORBIDDEN_PATH_PREFIXES) {
    const lowerPrefix = prefix.toLowerCase();
    if (matchesPrefix(lowerPath, lowerPrefix) || matchesPrefix(decodedLowerPath, lowerPrefix)) {
      return true;
    }
  }

  for (const key of parsed.searchParams.keys()) {
    if (FORBIDDEN_QUERY_PARAM_SET.has(key.toLowerCase())) {
      return true;
    }
  }

  return false;
}

/**
 * Ověří, zda URL představuje povolenou obálku knihy pro `stale-while-revalidate` cache.
 * @param {string} urlString
 * @param {string} appOrigin
 * @param {string} [destination]
 * @returns {boolean}
 */
export function isCoverImageRequest(urlString, appOrigin, destination = "") {
  let parsed;
  try {
    parsed = new URL(urlString, appOrigin);
  } catch {
    return false;
  }

  if (hasPathTraversal(parsed.pathname)) {
    return false;
  }

  const normalizedOrigin = new URL(appOrigin).origin;
  const host = parsed.hostname.toLowerCase();
  const normalizedPath = normalizePathname(parsed.pathname);
  const lowerPath = normalizedPath.toLowerCase();

  if (parsed.origin === normalizedOrigin) {
    if (lowerPath === "/sw.js" || matchesPrefix(lowerPath, "/api/")) {
      return false;
    }
    if (STATIC_SHELL_SET.has(normalizedPath)) {
      return false;
    }
    return destination === "image" || IMAGE_EXT_RE.test(normalizedPath);
  }

  if (ALLOWED_COVER_HOSTS.includes(host) || host.endsWith(".mzstatic.com")) {
    return true;
  }

  if (
    host.endsWith(".supabase.co") &&
    lowerPath.startsWith("/storage/v1/object/public/covers/")
  ) {
    return true;
  }

  return false;
}

/**
 * Klasifikuje fetch požadavek v Service Workeru na strategii cache.
 * @param {{
 *   url: string;
 *   method?: string;
 *   mode?: string;
 *   destination?: string;
 *   headers?: Headers | Record<string, string> | null;
 *   appOrigin?: string;
 * }} req
 * @returns {"network-only" | "cache-first" | "network-first" | "stale-while-revalidate"}
 */
export function classifySwRequest(req) {
  if (isForbiddenCacheRequest(req)) {
    return "network-only";
  }

  const appOrigin = req.appOrigin ?? "https://knihoteka.local";
  let parsed;
  try {
    parsed = new URL(req.url, appOrigin);
  } catch {
    return "network-only";
  }

  const normalizedOrigin = new URL(appOrigin).origin;
  const sameOrigin = parsed.origin === normalizedOrigin;
  const normalizedPath = normalizePathname(parsed.pathname);

  if (sameOrigin) {
    if (
      normalizedPath.toLowerCase().startsWith("/_next/static/") ||
      STATIC_SHELL_SET.has(normalizedPath)
    ) {
      return "cache-first";
    }

    const accept = (getHeaderValue(req.headers, "accept") ?? "").toLowerCase();
    if (
      req.mode === "navigate" ||
      req.destination === "document" ||
      accept.includes("text/html")
    ) {
      return "network-first";
    }
  }

  if (isCoverImageRequest(parsed.href, normalizedOrigin, req.destination ?? "")) {
    return "stale-while-revalidate";
  }

  return "network-only";
}

/**
 * Rozhodne, zda má být cache smazána při aktivaci nového Service Workeru.
 * @param {string} cacheName
 * @returns {boolean}
 */
export function shouldDeleteCacheOnActivate(cacheName) {
  return (
    typeof cacheName === "string" &&
    cacheName.startsWith("knihoteka-") &&
    !ACTIVE_CACHE_NAMES.includes(cacheName)
  );
}
