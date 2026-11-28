// Offline testy klienta Google Books API nad zachycenými reálnými odpověďmi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createGoogleBooksClient,
  GoogleBooksError,
  normalizeGoogleVolume,
  redactApiKey,
} from '../src/google.mjs';

function loadFixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/google/${name}`, import.meta.url), 'utf8'));
}

const fxSearchHana = loadFixture('search-hana.json');
const fxIsbnHana = loadFixture('isbn-9788075770813.json');
const fxIsbnSaturnin = loadFixture('isbn-9788024606835.json');
const fxEmpty = loadFixture('empty.json');

const TEST_KEY = 'AIzaSyFakeTestKeyDoNotLeak12345';

function createFakeFetch(overrides = new Map()) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, headers: init?.headers });
    const parsed = new URL(url);
    const q = parsed.searchParams.get('q');

    if (overrides.has(q)) {
      const ov = overrides.get(q);
      return { ok: ov.status < 400, status: ov.status, json: async () => ov.body };
    }
    if (q === 'isbn:9788075770813') return { ok: true, status: 200, json: async () => fxIsbnHana.body };
    if (q === 'isbn:9788024606835') return { ok: true, status: 200, json: async () => fxIsbnSaturnin.body };
    if (q === 'isbn:9788098765438') return { ok: true, status: 200, json: async () => fxEmpty.body };
    if (q === 'Hana Mornštajnová') return { ok: true, status: 200, json: async () => fxSearchHana.body };
    return { ok: true, status: 200, json: async () => fxEmpty.body };
  };
  return { impl, calls };
}

const noWait = { sleep: async () => {} };

test('lookupIsbn normalizuje českou knihu z Google Books včetně obálky HTTPS, stran a anotace', async () => {
  const { impl, calls } = createFakeFetch();
  const gb = createGoogleBooksClient({ apiKey: TEST_KEY, fetchImpl: impl, ...noWait });
  const book = await gb.lookupIsbn('80-7577-081-1'); // ISBN-10 -> 9788075770813

  assert.equal(book.source, 'google');
  assert.equal(book.id, '2RsvDwAAQBAJ');
  assert.equal(book.isbn13, '9788075770813');
  assert.equal(book.title, 'Hana');
  assert.deepEqual(book.authors, ['Alena Mornštajnová']);
  assert.deepEqual(book.publishers, ['HOST']);
  assert.equal(book.publishYear, 2017);
  assert.equal(book.pages, 310);
  assert.deepEqual(book.languages, ['cs']);
  assert.deepEqual(book.subjects, ['Fiction']);
  assert.match(book.description, /Třetí román úspěšné české autorky/);
  assert.match(book.coverUrl, /^https:\/\/books\.google\.com\/books\/content\?/);
  assert.equal(calls.length, 1);
  // Klíč nesmí být uložen v cache klíči
  for (const cacheKey of gb._cache.keys()) {
    assert.ok(!cacheKey.includes(TEST_KEY));
  }
});

test('Saturnin (9788024606835): OTHER identifikátor STANFORD se ignoruje v isbn13, ale záznam se vrátí', async () => {
  const { impl } = createFakeFetch();
  const gb = createGoogleBooksClient({ apiKey: TEST_KEY, fetchImpl: impl, ...noWait });
  const book = await gb.lookupIsbn('9788024606835');

  assert.equal(book.title, 'Saturnin');
  assert.equal(book.isbn13, null);
  assert.deepEqual(book.isbns, []);
  assert.equal(book.pages, 272);
  assert.match(book.coverUrl, /^https:\/\//);
});

test('normalizeGoogleVolume ignoruje OTHER (IND:/UOM:) a pageCount: 0, konvertuje http:// obálku na https://', () => {
  const vol = normalizeGoogleVolume({
    id: 'test1',
    volumeInfo: {
      title: 'Spalovač mrtvol',
      industryIdentifiers: [{ type: 'OTHER', identifier: 'IND:30000086899790' }],
      pageCount: 0,
      imageLinks: { smallThumbnail: 'http://books.google.com/thumb.jpg' },
    },
  });
  assert.equal(vol.isbn13, null);
  assert.equal(vol.pages, null);
  assert.equal(vol.coverUrl, 'https://books.google.com/thumb.jpg');

  // Z reálného search-hana.json 3. položka má pageCount: 0
  const bacHana = normalizeGoogleVolume(fxSearchHana.body.items[2]);
  assert.equal(bacHana.pages, null);
  assert.equal(bacHana.title, 'Bác Hana: tiểu thuyết');
});

test('lookupIsbn vrací null při 0 výsledcích nebo konfliktním cizím ISBN, RangeError pro neplatné ISBN', async () => {
  const { impl } = createFakeFetch(
    new Map([
      [
        'isbn:9788074919404',
        {
          status: 200,
          body: {
            totalItems: 1,
            items: [
              {
                id: 'wrong',
                volumeInfo: {
                  title: 'Cizí kniha',
                  industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780132350884' }],
                },
              },
            ],
          },
        },
      ],
    ]),
  );
  const gb = createGoogleBooksClient({ apiKey: TEST_KEY, fetchImpl: impl, ...noWait });
  assert.equal(await gb.lookupIsbn('9788098765438'), null);
  assert.equal(await gb.lookupIsbn('9788074919404'), null);
  await assert.rejects(gb.lookupIsbn('abc'), RangeError);
});

test('search vrací normalizované položky', async () => {
  const { impl } = createFakeFetch();
  const gb = createGoogleBooksClient({ apiKey: TEST_KEY, fetchImpl: impl, ...noWait });
  const results = await gb.search('Hana Mornštajnová', { limit: 5, lang: 'cs' });
  assert.equal(results.length, 3);
  assert.equal(results[0].isbn13, '9788075770813');
  assert.equal(results[2].pages, null);
});

test('chybějící API klíč vyhodí GoogleBooksError 401 a chyby nikdy neprozradí klíč', async () => {
  const noKey = createGoogleBooksClient({ fetchImpl: async () => ({ ok: true, status: 200 }), ...noWait });
  await assert.rejects(
    noKey.lookupIsbn('9788075770813'),
    (e) => e instanceof GoogleBooksError && e.status === 401,
  );

  for (const status of [403, 429, 503]) {
    const errClient = createGoogleBooksClient({
      apiKey: TEST_KEY,
      fetchImpl: async () => ({ ok: false, status }),
      ...noWait,
    });
    await assert.rejects(
      errClient.search('Hana'),
      (e) =>
        e instanceof GoogleBooksError &&
        e.status === status &&
        !e.message.includes(TEST_KEY),
    );
  }

  assert.equal(
    redactApiKey(`Chyba na https://www.googleapis.com/books/v1/volumes?q=test&key=${TEST_KEY}`, TEST_KEY),
    'Chyba na https://www.googleapis.com/books/v1/volumes?q=test&key=REDACTED',
  );
});

test('cache TTL v Google Books klientu funguje a bez nového síťového volání nekontroluje apiKey', async () => {
  const { impl, calls } = createFakeFetch();
  let t = 50_000;
  const gb = createGoogleBooksClient({ apiKey: TEST_KEY, fetchImpl: impl, now: () => t, cacheTtlMs: 60_000, ...noWait });
  await gb.lookupIsbn('9788075770813');
  await gb.lookupIsbn('9788075770813');
  assert.equal(calls.length, 1);
  assert.equal(gb.stats.cacheHits, 1);
  t += 65_000;
  await gb.lookupIsbn('9788075770813');
  assert.equal(calls.length, 2);
});

test('síťová výjimka fetchImpl a chyba res.json() nikdy nepropustí API klíč ani přes cause/stack', async () => {
  const secretKey = 'AIzaSy+Secret/Key=Test&Leak';
  const netErrClient = createGoogleBooksClient({
    apiKey: secretKey,
    fetchImpl: async (fullUrl) => {
      throw new TypeError(`fetch failed for ${fullUrl}`);
    },
    ...noWait,
  });

  await assert.rejects(
    netErrClient.lookupIsbn('9788075770813'),
    (e) => {
      assert.ok(e instanceof GoogleBooksError);
      assert.equal(e.status, 502);
      assert.equal(e.cause, undefined);
      assert.ok(!e.message.includes(secretKey));
      assert.ok(!e.message.includes(encodeURIComponent(secretKey)));
      assert.ok(!String(e.stack).includes(secretKey));
      assert.ok(!String(e.stack).includes(encodeURIComponent(secretKey)));
      assert.ok(e.message.includes('key=REDACTED'));
      return true;
    },
  );

  const jsonErrClient = createGoogleBooksClient({
    apiKey: secretKey,
    fetchImpl: async (fullUrl) => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError(`Unexpected token in ${fullUrl}`);
      },
    }),
    ...noWait,
  });

  await assert.rejects(
    jsonErrClient.search('Hana'),
    (e) => {
      assert.ok(e instanceof GoogleBooksError);
      assert.equal(e.status, 502);
      assert.equal(e.cause, undefined);
      assert.ok(!e.message.includes(secretKey));
      assert.ok(!e.message.includes(encodeURIComponent(secretKey)));
      return true;
    },
  );
});

test('normalizeGoogleVolume přeskočí whitespace thumbnail a použije smallThumbnail', () => {
  const vol = normalizeGoogleVolume({
    id: 'ws1',
    volumeInfo: {
      title: 'Test',
      imageLinks: {
        thumbnail: '   ',
        smallThumbnail: 'http://books.google.com/small.jpg ',
      },
    },
  });
  assert.equal(vol.coverUrl, 'https://books.google.com/small.jpg');

  const emptyBoth = normalizeGoogleVolume({
    id: 'ws2',
    volumeInfo: {
      title: 'Test 2',
      imageLinks: { thumbnail: '  ', smallThumbnail: '\t' },
    },
  });
  assert.equal(emptyBoth.coverUrl, null);
});
