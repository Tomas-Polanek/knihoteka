// Offline testy klienta Open Library nad skutečnými odpověďmi nahranými `npm run fixtures`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createOpenLibraryClient, createRateLimiter, OL_BASE, DEFAULT_UA } from '../src/openlibrary.mjs';

const dir = new URL('./fixtures/', import.meta.url);
const fixtures = new Map(
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => {
      const fx = JSON.parse(readFileSync(new URL(entry.name, dir), 'utf8'));
      return [OL_BASE + fx.path, fx];
    }),
);

/** Falešný fetch: vrací nahrané odpovědi, zaznamenává volání; neznámá URL = 404 (jako OL). */
function fakeFetch() {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, headers: init.headers });
    const fx = fixtures.get(url);
    if (!fx) return { ok: false, status: 404, json: async () => ({ error: 'notfound' }) };
    return { ok: fx.status < 400, status: fx.status, json: async () => fx.body };
  };
  return { impl, calls };
}

const noWait = { sleep: async () => {} };

test('lookupIsbn normalizuje vydání a doplní klíč díla (Work)', async () => {
  const { impl, calls } = fakeFetch();
  const ol = createOpenLibraryClient({ fetchImpl: impl, ...noWait });
  const book = await ol.lookupIsbn('80-246-0683-6'); // ISBN-10 vstup
  assert.equal(book.isbn13, '9788024606835');
  assert.equal(book.editionKey, 'OL17228507M');
  assert.equal(book.workKey, 'OL11117272W');
  assert.equal(book.title, 'Saturnin');
  assert.deepEqual(book.authors, ['Zdeněk Jirotka']);
  assert.equal(book.pages, 263);
  assert.equal(book.publishYear, 2003);
  assert.match(book.byStatement, /translation, Mark Corner/);
  // Zjištění z ověření: české ISBN (978-80) může být anglický překlad.
  assert.deepEqual(book.languages, ['eng']);
  assert.match(book.coverUrl, /^https:\/\/covers\.openlibrary\.org\/b\/id\/\d+-M\.jpg$/);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.headers['User-Agent'] === DEFAULT_UA));
});

test('neexistující ISBN vrací null (→ ruční zadání), neplatné ISBN vyhodí chybu', async () => {
  const { impl } = fakeFetch();
  const ol = createOpenLibraryClient({ fetchImpl: impl, ...noWait });
  assert.equal(await ol.lookupIsbn('9788000000008'), null);
  await assert.rejects(ol.lookupIsbn('123'), RangeError);
});

test('nekonzistentní data OL: /api/books a /isbn vrací jiné vydání → bez Work, s příznakem', async () => {
  // Zjištění z živého ověření (2026-11-24): pro „dummy“ ISBN 9780000000002 vrací
  // /api/books „The three voices of poetry“ (OL43684247M), ale /isbn „ASTRAL“ (OL62720706M).
  const { impl } = fakeFetch();
  const ol = createOpenLibraryClient({ fetchImpl: impl, ...noWait });
  const rec = await ol.lookupIsbn('9780000000002');
  assert.equal(rec.editionKey, 'OL43684247M');
  assert.equal(rec.inconsistent, true);
  assert.equal(rec.workKey, null, 'Work z cizího vydání se nepřebírá');
  assert.deepEqual(rec.authors, []);
  assert.equal(rec.coverUrl, null);
});

test('konzistentní záznam nemá příznak inconsistent', async () => {
  const { impl } = fakeFetch();
  const ol = createOpenLibraryClient({ fetchImpl: impl, ...noWait });
  assert.equal((await ol.lookupIsbn('9788024606835')).inconsistent, false);
});

test('search vrací díla s českými vydáními a obálkami, česká první', async () => {
  const { impl } = fakeFetch();
  const ol = createOpenLibraryClient({ fetchImpl: impl, ...noWait });
  const res = await ol.search('Válka s mloky Čapek', { limit: 5 });
  assert.ok(res.length > 0);
  assert.ok(res[0].hasPreferredLanguage, 'první výsledek má české vydání');
  assert.ok(res.some((r) => /mlok/i.test(r.title)));
  assert.ok(res.some((r) => r.authors.some((a) => /Čapek/.test(a))));
  assert.ok(res.every((r) => r.isbn13.every((i) => /^97[89]\d{10}$/.test(i))));
  const idx = res.findIndex((r) => !r.hasPreferredLanguage);
  if (idx >= 0) assert.ok(res.slice(idx).every((r) => !r.hasPreferredLanguage), 'řazení: česká vydání před ostatními');
});

test('cache: opakovaný dotaz nejde na síť, po vypršení TTL ano', async () => {
  const { impl, calls } = fakeFetch();
  let t = 1_000_000;
  const ol = createOpenLibraryClient({ fetchImpl: impl, now: () => t, cacheTtlMs: 60_000, ...noWait });
  await ol.lookupIsbn('9788024606835');
  await ol.lookupIsbn('9788024606835');
  assert.equal(calls.length, 2);
  assert.equal(ol.stats.cacheHits, 2);
  t += 61_000;
  await ol.lookupIsbn('9788024606835');
  assert.equal(calls.length, 4);
});

test('HTTP chyba (např. 429/503) se propaguje jako OpenLibraryError', async () => {
  const ol = createOpenLibraryClient({ fetchImpl: async () => ({ ok: false, status: 503 }), ...noWait });
  await assert.rejects(ol.search('cokoli'), (e) => e.name === 'OpenLibraryError' && e.status === 503);
});

test('rate limiter dodrží max. 3 požadavky za sekundu', async () => {
  let t = 0;
  const waits = [];
  const wait = createRateLimiter(3, { now: () => t, sleep: async (ms) => { waits.push(ms); t += ms; } });
  for (let i = 0; i < 4; i++) await wait();
  assert.equal(waits.length, 3);
  assert.ok(Math.abs(t - 1000) < 1e-6, `4 požadavky trvají ≥ 1 s (t=${t})`);
});
