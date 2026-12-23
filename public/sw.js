const CACHE_VERSION = "v1";
const SHELL_CACHE_NAME = "knihoteka-shell-" + CACHE_VERSION;
const HTML_CACHE_NAME = "knihoteka-html-" + CACHE_VERSION;
const STATIC_CACHE_NAME = "knihoteka-static-" + CACHE_VERSION;
const COVER_CACHE_NAME = "knihoteka-covers-" + CACHE_VERSION;

const ACTIVE_CACHE_NAMES = [
  SHELL_CACHE_NAME,
  HTML_CACHE_NAME,
  STATIC_CACHE_NAME,
  COVER_CACHE_NAME,
];

const SHELL_ASSETS = [
  "/",
  "/manifest.json",
  "/icon.svg",
  "/squircle.svg",
  "/apple-touch-icon.png",
  "/icon-maskable-512.png",
];

const STATIC_SHELL_SET = new Set(SHELL_ASSETS.filter(function (p) { return p !== "/"; }));

const ALLOWED_COVER_HOSTS = [
  "books.google.com",
  "covers.openlibrary.org",
  "assets.hardcover.app",
];

const FORBIDDEN_PATH_PREFIXES = [
  "/auth/v1/",
  "/rest/v1/",
  "/functions/v1/",
  "/realtime/v1/",
  "/graphql/v1/",
  "/storage/v1/object/authenticated/",
  "/storage/v1/object/sign/",
];

const FORBIDDEN_QUERY_PARAMS = [
  "access_token",
  "refresh_token",
  "apikey",
  "token",
  "code",
];

const FORBIDDEN_QUERY_PARAM_SET = new Set(
  FORBIDDEN_QUERY_PARAMS.map(function (p) { return p.toLowerCase(); })
);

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
    for (let j = 0; j < segments.length; j += 1) {
      const seg = segments[j];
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
  for (let j = 0; j < segments.length; j += 1) {
    const seg = segments[j];
    if (seg === ".." || seg.startsWith("..;")) {
      return true;
    }
  }
  return false;
}

function matchesPrefix(pathname, prefix) {
  const cleanPrefix = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  return pathname === cleanPrefix || pathname.startsWith(prefix);
}

function hasHeader(headers, name) {
  if (!headers) return false;
  if (typeof headers.get === "function") {
    const val = headers.get(name);
    return val !== null && val !== undefined && String(val).trim() !== "";
  }
  const target = name.toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i].toLowerCase() === target) {
      const val = headers[keys[i]];
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        return true;
      }
    }
  }
  return false;
}

function hasForbiddenHeader(headers) {
  return hasHeader(headers, "authorization") || hasHeader(headers, "apikey");
}

function getHeader(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") {
    return headers.get(name) || "";
  }
  const lower = name.toLowerCase();
  const entries = Object.entries(headers);
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i][0].toLowerCase() === lower) {
      return String(entries[i][1] || "");
    }
  }
  return "";
}

function isForbiddenRequest(request, appOrigin) {
  if (!request || !request.url) return true;
  if ((request.method || "GET").toUpperCase() !== "GET") return true;

  let parsed;
  try {
    parsed = new URL(request.url, appOrigin);
  } catch {
    return true;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return true;
  }

  if (hasForbiddenHeader(request.headers)) {
    return true;
  }

  if (hasPathTraversal(parsed.pathname)) {
    return true;
  }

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

  for (let i = 0; i < FORBIDDEN_PATH_PREFIXES.length; i += 1) {
    const lowerPrefix = FORBIDDEN_PATH_PREFIXES[i].toLowerCase();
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

function isCoverRequest(parsed, appOrigin, destination) {
  if (hasPathTraversal(parsed.pathname)) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  const normalizedPath = normalizePathname(parsed.pathname);
  const lowerPath = normalizedPath.toLowerCase();

  if (parsed.origin === appOrigin) {
    if (lowerPath === "/sw.js" || matchesPrefix(lowerPath, "/api/")) {
      return false;
    }
    if (STATIC_SHELL_SET.has(normalizedPath)) {
      return false;
    }
    return destination === "image" || IMAGE_EXT_RE.test(normalizedPath);
  }

  if (ALLOWED_COVER_HOSTS.indexOf(host) !== -1 || host.endsWith(".mzstatic.com")) {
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

function classifyRequest(request, appOrigin) {
  if (isForbiddenRequest(request, appOrigin)) {
    return { strategy: "network-only", pathname: "" };
  }

  const parsed = new URL(request.url, appOrigin);
  const sameOrigin = parsed.origin === appOrigin;
  const normalizedPath = normalizePathname(parsed.pathname);

  if (sameOrigin) {
    if (
      normalizedPath.toLowerCase().startsWith("/_next/static/") ||
      STATIC_SHELL_SET.has(normalizedPath)
    ) {
      return { strategy: "cache-first", pathname: normalizedPath };
    }

    const accept = getHeader(request.headers, "accept").toLowerCase();
    if (
      request.mode === "navigate" ||
      request.destination === "document" ||
      accept.indexOf("text/html") !== -1
    ) {
      return { strategy: "network-first", pathname: normalizedPath };
    }
  }

  if (isCoverRequest(parsed, appOrigin, request.destination || "")) {
    return { strategy: "stale-while-revalidate", pathname: normalizedPath };
  }

  return { strategy: "network-only", pathname: normalizedPath };
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(SHELL_CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(SHELL_ASSETS);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return (
                key.startsWith("knihoteka-") &&
                ACTIVE_CACHE_NAMES.indexOf(key) === -1
              );
            })
            .map(function (key) {
              return caches.delete(key);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "CLEAR_RUNTIME_CACHE") {
    event.waitUntil(
      Promise.all([
        caches.delete(COVER_CACHE_NAME),
        caches.delete(HTML_CACHE_NAME),
      ])
    );
  }
});

self.addEventListener("fetch", function (event) {
  const request = event.request;
  const appOrigin = self.location.origin;
  const classified = classifyRequest(request, appOrigin);

  if (classified.strategy === "network-only") {
    return;
  }

  if (classified.strategy === "cache-first") {
    const targetCache = STATIC_SHELL_SET.has(classified.pathname)
      ? SHELL_CACHE_NAME
      : STATIC_CACHE_NAME;
    event.respondWith(
      caches.match(request).then(function (cached) {
        if (cached) return cached;
        return fetch(request).then(function (response) {
          if (response && response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches
                .open(targetCache)
                .then(function (cache) {
                  return cache.put(request, copy);
                })
                .catch(function () {})
            );
          }
          return response;
        });
      })
    );
    return;
  }

  if (classified.strategy === "network-first") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches
                .open(HTML_CACHE_NAME)
                .then(function (cache) {
                  return cache.put(request, copy);
                })
                .catch(function () {})
            );
          }
          return response;
        })
        .catch(async function () {
          const htmlCache = await caches.open(HTML_CACHE_NAME);
          const cachedPage = await htmlCache.match(request);
          if (cachedPage) return cachedPage;
          const shellCache = await caches.open(SHELL_CACHE_NAME);
          const cachedRoot = await shellCache.match("/");
          if (cachedRoot) return cachedRoot;
          return new Response("Offline", { status: 503, statusText: "Offline" });
        })
    );
    return;
  }

  if (classified.strategy === "stale-while-revalidate") {
    event.respondWith(
      caches.open(COVER_CACHE_NAME).then(async function (cache) {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then(function (response) {
            if (response && (response.ok || response.type === "opaque")) {
              return cache
                .put(request, response.clone())
                .catch(function () {})
                .then(function () {
                  return response;
                });
            }
            return response;
          })
          .catch(function () {
            return null;
          });

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const networkResponse = await networkPromise;
        if (networkResponse) return networkResponse;
        return new Response("", { status: 504, statusText: "Offline" });
      })
    );
  }
});
