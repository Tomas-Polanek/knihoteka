import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {
  ACTIVE_CACHE_NAMES,
  classifySwRequest,
  COVER_CACHE_NAME,
  HTML_CACHE_NAME,
  isCoverImageRequest,
  isForbiddenCacheRequest,
  SHELL_ASSETS,
  SHELL_CACHE_NAME,
  shouldDeleteCacheOnActivate,
  STATIC_CACHE_NAME,
} from "./swCachePolicy.mjs";

const APP_ORIGIN = "https://knihoteka.app";
const SW_PATH = new URL("../../public/sw.js", import.meta.url);

function makeMockResponse(body, init = {}) {
  const status = init.status ?? 200;
  const type = init.type ?? "basic";
  return {
    body,
    status,
    statusText: init.statusText ?? "OK",
    type,
    ok: type === "opaque" ? false : status >= 200 && status < 300,
    clone() {
      return makeMockResponse(body, init);
    },
  };
}

function createSwVmHarness(fetchImpl, options = {}) {
  const swSource = fs.readFileSync(SW_PATH, "utf8");
  const cacheStores = new Map();
  const listeners = new Map();
  let skipWaitingCalled = false;
  let clientsClaimCalled = false;
  const cachePutCalls = [];
  const cacheOpenCalls = [];

  function requestKey(reqOrUrl) {
    if (typeof reqOrUrl === "string") {
      return new URL(reqOrUrl, APP_ORIGIN).href;
    }
    return new URL(reqOrUrl.url, APP_ORIGIN).href;
  }

  function wrapCache(name) {
    if (!cacheStores.has(name)) {
      cacheStores.set(name, new Map());
    }
    const store = cacheStores.get(name);
    return {
      async match(reqOrUrl) {
        return store.get(requestKey(reqOrUrl)) ?? undefined;
      },
      async put(reqOrUrl, response) {
        if (typeof options.putImpl === "function") {
          return await options.putImpl(name, reqOrUrl, response, store);
        }
        cachePutCalls.push({ cache: name, url: requestKey(reqOrUrl) });
        store.set(requestKey(reqOrUrl), response);
      },
      async addAll(urls) {
        for (const u of urls) {
          const res = await sandbox.fetch(new URL(u, APP_ORIGIN).href);
          if (!res || !res.ok) {
            throw new Error(`Precache failed for ${u}`);
          }
          await this.put(u, res);
        }
      },
    };
  }

  const cachesMock = {
    async open(name) {
      cacheOpenCalls.push(name);
      return wrapCache(name);
    },
    async match(reqOrUrl) {
      const key = requestKey(reqOrUrl);
      for (const store of cacheStores.values()) {
        if (store.has(key)) return store.get(key);
      }
      return undefined;
    },
    async keys() {
      return Array.from(cacheStores.keys());
    },
    async delete(name) {
      return cacheStores.delete(name);
    },
  };

  const sandbox = {
    URL,
    Set,
    Map,
    Promise,
    Response: class MockResponse {
      constructor(body, init = {}) {
        return makeMockResponse(body, init);
      }
    },
    caches: cachesMock,
    fetch: fetchImpl,
    self: {
      location: { origin: APP_ORIGIN },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      },
      async skipWaiting() {
        skipWaitingCalled = true;
      },
      clients: {
        async claim() {
          clientsClaimCalled = true;
        },
      },
    },
  };

  vm.runInNewContext(swSource, sandbox, { filename: "public/sw.js" });

  async function dispatchLifecycle(type, extra = {}) {
    const waits = [];
    const fn = listeners.get(type);
    assert.ok(fn, `Missing SW listener for ${type}`);
    fn({
      ...extra,
      waitUntil(p) {
        waits.push(Promise.resolve(p));
      },
    });
    await Promise.all(waits);
  }

  async function dispatchFetch(req) {
    const waits = [];
    let responsePromise = null;
    let respondWithCalled = false;
    const fn = listeners.get("fetch");
    assert.ok(fn, "Missing SW listener for fetch");
    fn({
      request: {
        method: "GET",
        mode: "cors",
        destination: "",
        headers: new Headers(),
        ...req,
      },
      respondWith(p) {
        respondWithCalled = true;
        responsePromise = Promise.resolve(p);
      },
      waitUntil(p) {
        waits.push(Promise.resolve(p));
      },
    });
    const response = responsePromise ? await responsePromise : null;
    await Promise.all(waits);
    return { respondWithCalled, response };
  }

  return {
    cacheStores,
    cachePutCalls,
    cacheOpenCalls,
    dispatchLifecycle,
    dispatchFetch,
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get clientsClaimCalled() {
      return clientsClaimCalled;
    },
  };
}

test("swCachePolicy zakazuje cachování API, auth, Supabase dat, hlaviček a ne-GET metod", () => {
  const forbiddenRequests = [
    { url: `${APP_ORIGIN}/api/books?q=dune`, method: "GET" },
    { url: `${APP_ORIGIN}/api/admin`, method: "POST" },
    { url: `${APP_ORIGIN}/api/keepalive`, method: "GET" },
    { url: `${APP_ORIGIN}/sw.js`, method: "GET" },
    { url: "https://xyz.supabase.co/rest/v1/books?select=*", method: "GET" },
    { url: "https://xyz.supabase.co/auth/v1/user", method: "GET" },
    { url: "https://xyz.supabase.co/functions/v1/admin", method: "GET" },
    { url: "https://xyz.supabase.co/realtime/v1/websocket", method: "GET" },
    { url: "https://xyz.supabase.co/graphql/v1", method: "GET" },
    { url: "https://xyz.supabase.co/storage/v1/object/authenticated/covers/u1/1.webp", method: "GET" },
    { url: "https://xyz.supabase.co/storage/v1/object/sign/covers/u1/1.webp?token=abc", method: "GET" },
    { url: `${APP_ORIGIN}/?access_token=secret`, method: "GET" },
    { url: `${APP_ORIGIN}/`, method: "POST" },
    { url: `${APP_ORIGIN}/manifest.json`, method: "GET", headers: { Authorization: "Bearer xyz" } },
    { url: `${APP_ORIGIN}/manifest.json`, method: "GET", headers: { apikey: "sb_key" } },
    { url: "chrome-extension://abc/page.html", method: "GET" },
  ];

  for (const req of forbiddenRequests) {
    assert.equal(
      isForbiddenCacheRequest({ ...req, appOrigin: APP_ORIGIN }),
      true,
      `Očekáván zákaz pro ${req.method} ${req.url}`
    );
    assert.equal(classifySwRequest({ ...req, appOrigin: APP_ORIGIN }), "network-only");
  }
});

test("swCachePolicy klasifikuje app shell, /_next/static/*, navigaci a obálky správně", () => {
  assert.equal(
    classifySwRequest({ url: `${APP_ORIGIN}/_next/static/chunks/app.js`, appOrigin: APP_ORIGIN }),
    "cache-first"
  );
  assert.equal(
    classifySwRequest({ url: `${APP_ORIGIN}/apple-touch-icon.png`, appOrigin: APP_ORIGIN }),
    "cache-first"
  );
  assert.equal(
    classifySwRequest({ url: `${APP_ORIGIN}/icon-maskable-512.png`, appOrigin: APP_ORIGIN }),
    "cache-first"
  );
  assert.equal(
    classifySwRequest({ url: `${APP_ORIGIN}/manifest.json`, appOrigin: APP_ORIGIN }),
    "cache-first"
  );
  assert.equal(
    classifySwRequest({ url: `${APP_ORIGIN}/`, mode: "navigate", appOrigin: APP_ORIGIN }),
    "network-first"
  );
  assert.equal(
    classifySwRequest({
      url: "https://books.google.com/books/content?id=123&printsec=frontcover",
      destination: "image",
      appOrigin: APP_ORIGIN,
    }),
    "stale-while-revalidate"
  );
  assert.equal(
    classifySwRequest({
      url: "https://covers.openlibrary.org/b/id/123-L.jpg",
      destination: "image",
      appOrigin: APP_ORIGIN,
    }),
    "stale-while-revalidate"
  );
  assert.equal(
    classifySwRequest({
      url: "https://xyz.supabase.co/storage/v1/object/public/covers/u1/1.webp",
      destination: "image",
      appOrigin: APP_ORIGIN,
    }),
    "stale-while-revalidate"
  );

  // Neznámý cross-origin obrázek se necachuje
  assert.equal(
    isCoverImageRequest("https://evil.example/tracker.png", APP_ORIGIN, "image"),
    false
  );
  assert.equal(shouldDeleteCacheOnActivate("knihoteka-shell-v0"), true);
  assert.equal(shouldDeleteCacheOnActivate(SHELL_CACHE_NAME), false);
  assert.equal(shouldDeleteCacheOnActivate("unrelated-cache"), false);
});

test("skutečný public/sw.js v node:vm provede install precache, activate úklid a obejde citlivé požadavky", async () => {
  const fetchedUrls = [];
  const harness = createSwVmHarness(async (reqOrUrl) => {
    const u = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
    fetchedUrls.push(u);
    return makeMockResponse(`ok:${u}`, { status: 200 });
  });

  // Předem vložíme zastaralou cache a cizí cache
  await harness.dispatchLifecycle("install");
  assert.equal(harness.skipWaitingCalled, true);
  const shellStore = harness.cacheStores.get(SHELL_CACHE_NAME);
  assert.ok(shellStore);
  for (const asset of SHELL_ASSETS) {
    assert.ok(shellStore.has(new URL(asset, APP_ORIGIN).href), `Chybí precache pro ${asset}`);
  }

  harness.cacheStores.set("knihoteka-shell-v0", new Map());
  harness.cacheStores.set("other-app-cache", new Map());
  await harness.dispatchLifecycle("activate");
  assert.equal(harness.clientsClaimCalled, true);
  assert.equal(harness.cacheStores.has("knihoteka-shell-v0"), false);
  assert.equal(harness.cacheStores.has("other-app-cache"), true);
  for (const active of [SHELL_CACHE_NAME]) {
    assert.ok(ACTIVE_CACHE_NAMES.includes(active));
  }

  // Citlivé requesty nesmí vyvolat respondWith ani sáhnout na cache
  harness.cachePutCalls.length = 0;
  const sensitive = [
    { url: `${APP_ORIGIN}/api/books?q=test` },
    { url: "https://abc.supabase.co/rest/v1/books?select=*" },
    { url: "https://abc.supabase.co/auth/v1/token", method: "POST" },
    { url: "https://abc.supabase.co/functions/v1/admin", method: "POST" },
    { url: `${APP_ORIGIN}/manifest.json`, headers: new Headers({ authorization: "Bearer x" }) },
  ];
  for (const req of sensitive) {
    const res = await harness.dispatchFetch(req);
    assert.equal(res.respondWithCalled, false, `SW nesmí zachytit ${req.url}`);
  }
  assert.equal(harness.cachePutCalls.length, 0);
});

test("skutečný public/sw.js v node:vm obslouží /_next/static/* (cache-first), navigace (network-first), opaque obálky a CLEAR_RUNTIME_CACHE", async () => {
  let online = true;
  let fetchCount = 0;
  const harness = createSwVmHarness(async (reqOrUrl) => {
    fetchCount += 1;
    const u = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
    if (!online) {
      throw new Error("TypeError: Failed to fetch");
    }
    if (u.startsWith("https://books.google.com/")) {
      return makeMockResponse("opaque-img", { status: 0, type: "opaque" });
    }
    return makeMockResponse(`net:${u}`, { status: 200 });
  });

  await harness.dispatchLifecycle("install");
  fetchCount = 0;

  // 1. /_next/static/* -> cache-first
  const staticUrl = `${APP_ORIGIN}/_next/static/chunks/main-123.js`;
  const s1 = await harness.dispatchFetch({ url: staticUrl });
  assert.equal(s1.respondWithCalled, true);
  assert.equal(s1.response.body, `net:${staticUrl}`);
  assert.equal(fetchCount, 1);
  assert.ok(harness.cacheStores.get(STATIC_CACHE_NAME)?.has(staticUrl));

  const s2 = await harness.dispatchFetch({ url: staticUrl });
  assert.equal(s2.response.body, `net:${staticUrl}`);
  assert.equal(fetchCount, 1, "Druhý požadavek na static chunk musí jít z cache bez fetch()");

  // 2. Navigace online -> uloží HTML do HTML_CACHE_NAME, offline -> fallback na cache / shell
  const navOnline = await harness.dispatchFetch({
    url: `${APP_ORIGIN}/`,
    mode: "navigate",
    destination: "document",
  });
  assert.equal(navOnline.response.body, `net:${APP_ORIGIN}/`);
  assert.ok(harness.cacheStores.get(HTML_CACHE_NAME)?.has(`${APP_ORIGIN}/`));

  online = false;
  const navOffline = await harness.dispatchFetch({
    url: `${APP_ORIGIN}/`,
    mode: "navigate",
    destination: "document",
  });
  assert.equal(navOffline.response.status, 200);
  assert.equal(navOffline.response.body, `net:${APP_ORIGIN}/`);

  // 3. Cross-origin opaque obálka -> stale-while-revalidate cachuje i opaque odpověď
  online = true;
  const coverUrl = "https://books.google.com/books/content?id=1";
  const c1 = await harness.dispatchFetch({ url: coverUrl, destination: "image" });
  assert.equal(c1.response.type, "opaque");
  assert.ok(harness.cacheStores.get(COVER_CACHE_NAME)?.has(coverUrl));

  online = false;
  const c2 = await harness.dispatchFetch({ url: coverUrl, destination: "image" });
  assert.equal(c2.response.type, "opaque");

  // 4. CLEAR_RUNTIME_CACHE smaže cover a HTML runtime cache, zachová shell cache
  await harness.dispatchLifecycle("message", { data: { type: "CLEAR_RUNTIME_CACHE" } });
  assert.equal(harness.cacheStores.has(COVER_CACHE_NAME), false);
  assert.equal(harness.cacheStores.has(HTML_CACHE_NAME), false);
  assert.equal(harness.cacheStores.has(SHELL_CACHE_NAME), true);
});

test("skutečný public/sw.js v node:vm bezpečně ošetří QuotaExceededError v stale-while-revalidate bez unhandledRejection", async () => {
  const unhandled = [];
  const onUnhandled = (reason) => {
    unhandled.push(reason);
  };
  process.on("unhandledRejection", onUnhandled);

  try {
    let putAttempts = 0;
    const harness = createSwVmHarness(
      async (reqOrUrl) => {
        const u = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
        return makeMockResponse(`fresh:${u}`, { status: 200 });
      },
      {
        async putImpl() {
          putAttempts += 1;
          const err = new Error("Cache storage quota exceeded");
          err.name = "QuotaExceededError";
          throw err;
        },
      }
    );

    // 1. Cache miss: fetch uspěje, cache.put vyhodí QuotaExceededError -> odpověď ze sítě se vrátí bez unhandledRejection
    const coverUrl1 = "https://books.google.com/books/content?id=quota1";
    const missRes = await harness.dispatchFetch({ url: coverUrl1, destination: "image" });
    assert.equal(missRes.respondWithCalled, true);
    assert.equal(missRes.response.status, 200);
    assert.equal(missRes.response.body, `fresh:${coverUrl1}`);

    // 2. Cache hit: cached odpověď se vrátí a revalidace na pozadí s QuotaExceededError nespadne
    const coverUrl2 = "https://books.google.com/books/content?id=quota2";
    harness.cacheStores.set(
      COVER_CACHE_NAME,
      new Map([[coverUrl2, makeMockResponse("cached-cover", { status: 200 })]])
    );
    const hitRes = await harness.dispatchFetch({ url: coverUrl2, destination: "image" });
    assert.equal(hitRes.respondWithCalled, true);
    assert.equal(hitRes.response.body, "cached-cover");

    await new Promise((resolve) => setTimeout(resolve, 25));
    assert.ok(putAttempts >= 2);
    assert.equal(unhandled.length, 0);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("swCachePolicy a public/sw.js v node:vm sjednoceně odmítají mixed-case query/cesty, dvojitá lomítka, traversal obálek a mixed-case plain headers", async () => {
  const harness = createSwVmHarness(async (reqOrUrl) => {
    const u = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
    return makeMockResponse(`ok:${u}`, { status: 200 });
  });

  const bypassCases = [
    { url: `${APP_ORIGIN}/?ACCESS_TOKEN=secret`, mode: "navigate", headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}/?ApiKey=secret`, mode: "navigate", headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}/?Code=oauthcode`, mode: "navigate", headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}/?Token=abc`, mode: "navigate", headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}/?Refresh_Token=xyz`, mode: "navigate", headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}//api/books`, headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}/API/books`, headers: { Accept: "text/html" } },
    { url: `${APP_ORIGIN}//sw.js` },
    { url: `${APP_ORIGIN}/SW.js` },
    { url: "https://abc.supabase.co/Auth/v1/user" },
    { url: "https://abc.supabase.co/REST/v1/books" },
    { url: "https://abc.supabase.co//rest/v1/books" },
    { url: "https://abc.supabase.co/Storage/v1/Object/Authenticated/covers/u1/1.webp" },
    {
      url: "https://abc.supabase.co/storage/v1/object/public/covers/%252e%252e/authenticated/secret.png",
      destination: "image",
    },
    {
      url: "https://abc.supabase.co/storage/v1/object/public/covers/%2e%2e/authenticated/secret.png",
      destination: "image",
    },
    {
      url: "https://abc.supabase.co/storage/v1/object/public/covers/u1/..%2fauthenticated/secret.png",
      destination: "image",
    },
    {
      url: `${APP_ORIGIN}/covers/%252e%252e/api/secret.png`,
      destination: "image",
    },
    {
      url: `${APP_ORIGIN}/`,
      mode: "navigate",
      headers: { AUTHORIZATION: "Bearer secret" },
    },
    {
      url: `${APP_ORIGIN}/manifest.json`,
      headers: { APIKEY: "sb_key" },
    },
  ];

  for (const req of bypassCases) {
    assert.equal(
      classifySwRequest({ ...req, appOrigin: APP_ORIGIN }),
      "network-only",
      `swCachePolicy musí vrátit network-only pro ${req.url}`
    );
    const vmRes = await harness.dispatchFetch(req);
    assert.equal(
      vmRes.respondWithCalled,
      false,
      `public/sw.js nesmí zachytit ${req.url}`
    );
  }

  assert.equal(
    isCoverImageRequest(
      "https://abc.supabase.co/storage/v1/object/public/covers/%252e%252e/authenticated/secret.png",
      APP_ORIGIN,
      "image"
    ),
    false
  );
  assert.equal(
    isCoverImageRequest(
      "https://abc.supabase.co/storage/v1/object/public/covers/u1/valid.webp",
      APP_ORIGIN,
      "image"
    ),
    true
  );
});

test("stránka dárku s přihlašovacími údaji za # jde vždy mimo Service Worker", async () => {
  const harness = createSwVmHarness(async () => makeMockResponse("ok", { status: 200 }));
  for (const path of ["/darek#WyJqYW5hIiwiaGVzbG8iXQ", "/darek", "/darek/", "//darek#x", "/DAREK#x", "/d%61rek#x"]) {
    const req = { url: APP_ORIGIN + path, mode: "navigate", destination: "document", headers: { Accept: "text/html" } };
    assert.equal(classifySwRequest({ ...req, appOrigin: APP_ORIGIN }), "network-only", path);
    assert.equal((await harness.dispatchFetch(req)).respondWithCalled, false, path);
  }
});
