import test from "node:test";
import assert from "node:assert/strict";
import {
  clearOfflineCaches,
  isNetworkLikeError,
  OFFLINE_BANNER_TEXT,
  OFFLINE_LIBRARY_CACHE_KEY,
  OFFLINE_READINGS_CACHE_KEY,
  OFFLINE_TIMELINE_CACHE_KEY,
  readOfflineCache,
  writeOfflineCache,
} from "./offlineCache.mjs";

function createMemoryStorage(options = {}) {
  const map = new Map();
  return {
    getItem(k) {
      if (options.throwOnGet) throw new Error("SecurityError");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (options.throwOnSet) throw new Error("QuotaExceededError");
      map.set(k, v);
    },
    removeItem(k) {
      if (options.throwOnRemove) throw new Error("SecurityError");
      map.delete(k);
    },
    _map: map,
  };
}

test("offlineCache exportuje očekávané klíče a český offline banner", () => {
  assert.equal(OFFLINE_LIBRARY_CACHE_KEY, "knihoteka_cached_library");
  assert.equal(OFFLINE_READINGS_CACHE_KEY, "knihoteka_cached_readings");
  assert.equal(OFFLINE_TIMELINE_CACHE_KEY, "knihoteka_cached_timeline");
  assert.equal(OFFLINE_BANNER_TEXT, "Offline režim — zobrazena uložená data");
});

test("writeOfflineCache a readOfflineCache ukládají a čtou data výhradně pro shodné userId", () => {
  const storage = createMemoryStorage();
  const sampleBooks = [{ id: 1, title: "Krakatit" }];

  assert.equal(writeOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-A", sampleBooks), true);
  assert.deepEqual(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-A"), sampleBooks);

  // Křížová kontaminace pro jiného uživatele nesmí vrátit data
  assert.equal(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-B"), null);
  assert.equal(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, ""), null);
  assert.equal(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, null), null);
});

test("readOfflineCache bezpečně odmítne poškozený JSON, neplatnou strukturu i starý formát bez userId", () => {
  const storage = createMemoryStorage();

  storage.setItem(OFFLINE_LIBRARY_CACHE_KEY, "{broken json");
  assert.equal(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-A"), null);

  // Starý formát holého pole bez obálky a userId
  storage.setItem(OFFLINE_LIBRARY_CACHE_KEY, JSON.stringify([{ id: 1 }]));
  assert.equal(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-A"), null);

  // Chybná verze obálky
  storage.setItem(
    OFFLINE_LIBRARY_CACHE_KEY,
    JSON.stringify({ v: 99, userId: "user-A", data: [] })
  );
  assert.equal(readOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-A"), null);
});

test("writeOfflineCache ošetří chybějící userId a QuotaExceededError bez pádu", () => {
  const storage = createMemoryStorage();
  assert.equal(writeOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "", []), false);
  assert.equal(writeOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, null, []), false);

  const fullStorage = createMemoryStorage({ throwOnSet: true });
  assert.equal(writeOfflineCache(fullStorage, OFFLINE_LIBRARY_CACHE_KEY, "user-A", [1]), false);
});

test("clearOfflineCaches smaže všechny tři cache klíče", () => {
  const storage = createMemoryStorage();
  writeOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, "user-A", [1]);
  writeOfflineCache(storage, OFFLINE_READINGS_CACHE_KEY, "user-A", [2]);
  writeOfflineCache(storage, OFFLINE_TIMELINE_CACHE_KEY, "user-A", [3]);
  storage.setItem("theme", "dark");

  clearOfflineCaches(storage);

  assert.equal(storage.getItem(OFFLINE_LIBRARY_CACHE_KEY), null);
  assert.equal(storage.getItem(OFFLINE_READINGS_CACHE_KEY), null);
  assert.equal(storage.getItem(OFFLINE_TIMELINE_CACHE_KEY), null);
  assert.equal(storage.getItem("theme"), "dark");
});

test("isNetworkLikeError rozpozná síťové chyby a ignoruje běžné aplikační chyby", () => {
  assert.equal(isNetworkLikeError(new TypeError("Failed to fetch")), true);
  assert.equal(isNetworkLikeError(new Error("NetworkError when attempting to fetch resource.")), true);
  assert.equal(isNetworkLikeError(new Error("Load failed")), true);
  assert.equal(isNetworkLikeError({ message: "TypeError: fetch failed", code: "" }), true);
  assert.equal(isNetworkLikeError({ message: "error", cause: { code: "ECONNREFUSED" } }), true);

  assert.equal(isNetworkLikeError(new Error("Nejsi přihlášen.")), false);
  assert.equal(isNetworkLikeError({ code: "23505", message: "duplicate key value" }), false);
  assert.equal(isNetworkLikeError(null), false);
});
