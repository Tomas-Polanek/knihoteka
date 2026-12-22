// Offline testy agregátoru metadat (Knihovny.cz + Google Books + Open Library) nad reálnými fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createKnihovnyClient } from '../src/knihovny.mjs';
import { createGoogleBooksClient } from '../src/google.mjs';
import { createOpenLibraryClient, OL_BASE } from '../src/openlibrary.mjs';
import { lookupBookMetadata, mergeBookMetadata } from '../src/aggregate.mjs';

function loadJson(rel) {
  return JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
}

const fxKhSaturnin = loadJson('./fixtures/knihovny/isbn-9788024606835.json');
const fxKhHana = loadJson('./fixtures/knihovny/isbn-9788074919404.json');
const fxKhSearchHana = loadJson('./fixtures/knihovny/search-hana.json');
const fxKhEmpty = loadJson('./fixtures/knihovny/empty.json');

const fxGbSaturnin = loadJson('./fixtures/google/isbn-9788024606835.json');
const fxGbHana = loadJson('./fixtures/google/isbn-9788075770813.json');
const fxGbSearchHana = loadJson('./fixtures/google/search-hana.json');
const fxGbEmpty = loadJson('./fixtures/google/empty.json');

const fxOlBooksSat = loadJson('./fixtures/books-9788024606835.json');
const fxOlIsbnSat = loadJson('./fixtures/isbn-9788024606835.json');
const fxOlBooksInconsistent = loadJson('./fixtures/books-9780000000002.json');
const fxOlIsbnInconsistent = loadJson('./fixtures/isbn-9780000000002.json');
const fxOlSearchMloci = loadJson('./fixtures/search-valka-s-mloky.json');

const noWait = { sleep: async () => {} };

function makeClients({ googleKey = 'fake-key-123', googleErrorStatus = null } = {}) {
  const kh = createKnihovnyClient({
    ...noWait,
    fetchImpl: async (url) => {
      const u = new URL(url);
      const q = u.searchParams.get('lookfor');
      if (q === '9788024606835') return { ok: true, status: 200, json: async () => fxKhSaturnin.body };
      if (q === '9788074919404') return { ok: true, status: 200, json: async () => fxKhHana.body };
      if (q === 'Hana Mornštajnová') return { ok: true, status: 200, json: async () => fxKhSearchHana.body };
      return { ok: true, status: 200, json: async () => fxKhEmpty.body };
    },
  });

  const gb = createGoogleBooksClient({
    apiKey: googleKey,
    ...noWait,
    fetchImpl: async (url) => {
      if (googleErrorStatus) return { ok: false, status: googleErrorStatus };
      const u = new URL(url);
      const q = u.searchParams.get('q');
      if (q === 'isbn:9788024606835') return { ok: true, status: 200, json: async () => fxGbSaturnin.body };
      if (q === 'isbn:9788075770813') return { ok: true, status: 200, json: async () => fxGbHana.body };
      if (q === 'Hana Mornštajnová') return { ok: true, status: 200, json: async () => fxGbSearchHana.body };
      return { ok: true, status: 200, json: async () => fxGbEmpty.body };
    },
  });

  const olMap = new Map([
    [OL_BASE + fxOlBooksSat.path, fxOlBooksSat],
    [OL_BASE + fxOlIsbnSat.path, fxOlIsbnSat],
    [OL_BASE + fxOlBooksInconsistent.path, fxOlBooksInconsistent],
    [OL_BASE + fxOlIsbnInconsistent.path, fxOlIsbnInconsistent],
    [OL_BASE + fxOlSearchMloci.path, fxOlSearchMloci],
  ]);

  const ol = createOpenLibraryClient({
    ...noWait,
    fetchImpl: async (url) => {
      const fx = olMap.get(url);
      if (!fx) return { ok: false, status: 404, json: async () => ({ error: 'notfound' }) };
      return { ok: fx.status < 400, status: fx.status, json: async () => fx.body };
    },
  });

  return { kh, gb, ol };
}

test('lookupBookMetadata spojí Knihovny.cz (česká metadata) + Google Books (obálka) + Open Library (Work/Edition)', async () => {
  const { kh, gb, ol } = makeClients();
  const out = await lookupBookMetadata('978-80-246-0683-5', {
    knihovny: kh,
    google: gb,
    openLibrary: ol,
  });

  assert.equal(out.mode, 'isbn');
  assert.equal(out.isbn13, '9788024606835');
  assert.deepEqual(out.errors, {});
  assert.equal(out.book.title, 'Saturnin');
  assert.deepEqual(out.book.authors, ['Zdeněk Jirotka']);
  assert.equal(out.book.pages, 263); // z Knihovny.cz (Google má 272)
  assert.deepEqual(out.book.subjects, ['humoristické romány', 'angličtina']); // české z Knihovny.cz
  assert.match(out.book.description, /Nutno říci, že Saturnin/); // česká anotace z Knihovny.cz
  assert.match(out.book.coverUrl, /^https:\/\/books\.google\.com\//); // obálka z Google Books
  assert.equal(out.book.workKey, 'OL11117272W');
  assert.equal(out.book.editionKey, 'OL17228507M');
  assert.equal(out.book.inconsistent, false);
  assert.deepEqual(out.book.usedSources, ['knihovny', 'google', 'openlibrary']);
});

test('lookupBookMetadata toleruje selhání jednoho adaptéru (např. chybějící/chybný Google klíč) a použije fallback obálku z OL', async () => {
  const { kh, gb, ol } = makeClients({ googleKey: 'secret-999', googleErrorStatus: 403 });
  const out = await lookupBookMetadata('9788024606835', {
    knihovny: kh,
    google: gb,
    openLibrary: ol,
  });

  assert.ok(out.errors.google);
  assert.ok(!out.errors.google.includes('secret-999'));
  assert.equal(out.book.title, 'Saturnin');
  assert.match(out.book.coverUrl, /^https:\/\/covers\.openlibrary\.org\//);
  assert.deepEqual(out.book.usedSources, ['knihovny', 'openlibrary']);
});

test('mergeBookMetadata doplní chybějící anotaci/žánry z Google a přebere příznak inconsistent z Open Library', () => {
  const merged = mergeBookMetadata(
    {
      knihovny: {
        title: 'Hana',
        authors: ['Alena Mornštajnová'],
        pages: 306,
        subjects: [],
        description: null,
        cnb: 'cnb002883522',
        coverUrl: null,
      },
      google: {
        title: 'Hana',
        subjects: ['Fiction'],
        description: 'Česká anotace z Google Books.',
        coverUrl: 'https://books.google.com/cover.jpg',
      },
      openLibrary: {
        inconsistent: true,
        workKey: null,
        editionKey: 'OL43684247M',
        coverUrl: 'https://covers.openlibrary.org/fallback.jpg',
      },
    },
    '9788074919404',
  );

  assert.equal(merged.cnb, 'cnb002883522');
  assert.deepEqual(merged.subjects, ['Fiction']);
  assert.equal(merged.description, 'Česká anotace z Google Books.');
  assert.equal(merged.coverUrl, 'https://books.google.com/cover.jpg');
  assert.equal(merged.inconsistent, true);
});

test('lookupBookMetadata pro neexistující ISBN vrací book: null a pro prázdný dotaz vyhodí RangeError', async () => {
  const { kh, gb, ol } = makeClients();
  const out = await lookupBookMetadata('9788098765438', {
    knihovny: kh,
    google: gb,
    openLibrary: ol,
  });
  assert.equal(out.book, null);
  await assert.rejects(lookupBookMetadata('   ', { knihovny: kh }), RangeError);
});

test('lookupBookMetadata pro textový dotaz sloučí výsledky a zvládne dílčí chybu adaptéru', async () => {
  const { kh, gb, ol } = makeClients();
  const out = await lookupBookMetadata('Hana Mornštajnová', {
    knihovny: kh,
    google: gb,
    openLibrary: ol,
  });

  assert.equal(out.mode, 'search');
  assert.ok(out.results.length >= 5);
  assert.ok(out.results.some((r) => r.isbn13 === '9788075770813' && r.coverUrl && r.description));
  assert.ok(out.results.some((r) => r.isbn13 === '9788074919404' && r.cnb === 'cnb002883522'));
});

test('lookupBookMetadata nepropustí Google API klíč do errors.google při síťové výjimce fetchImpl', async () => {
  const secretKey = 'AIzaSyAggregateLeakKey987654';
  const { kh, ol } = makeClients();
  const leakingGb = createGoogleBooksClient({
    apiKey: secretKey,
    ...noWait,
    fetchImpl: async (fullUrl) => {
      throw new TypeError(`Network error calling ${fullUrl}`);
    },
  });

  const isbnOut = await lookupBookMetadata('9788024606835', {
    knihovny: kh,
    google: leakingGb,
    openLibrary: ol,
  });
  assert.ok(isbnOut.errors.google);
  assert.ok(!isbnOut.errors.google.includes(secretKey));
  assert.ok(isbnOut.errors.google.includes('key=REDACTED'));

  const searchOut = await lookupBookMetadata('Hana Mornštajnová', {
    knihovny: kh,
    google: leakingGb,
    openLibrary: ol,
  });
  assert.ok(searchOut.errors.google);
  assert.ok(!searchOut.errors.google.includes(secretKey));
  assert.ok(searchOut.errors.google.includes('key=REDACTED'));
});

test('mergeBookMetadata použije openLibrary.subjects jako fallback a mergeSearchCandidates páruje přes všechna ISBN bez zahazování duplicit', async () => {
  const merged = mergeBookMetadata({
    knihovny: null,
    google: { title: 'Test', subjects: [] },
    openLibrary: { title: 'Test', subjects: ['Czech fiction', 'Drama'] },
  });
  assert.deepEqual(merged.subjects, ['Czech fiction', 'Drama']);

  const kh = {
    search: async () => [
      {
        source: 'knihovny',
        id: 'kh.1',
        isbn13: '9788074919404',
        isbns: ['9788074919404', '9788075770813'],
        title: 'Hana (váz.)',
        authors: ['Alena Mornštajnová'],
        subjects: ['romány'],
        cnb: 'cnb002883522',
      },
      {
        source: 'knihovny',
        id: 'kh.2',
        isbn13: '9788074919404',
        isbns: ['9788074919404'],
        title: 'Hana (2. vydání)',
        authors: ['Alena Mornštajnová'],
        subjects: ['romány'],
        cnb: 'cnb002999999',
      },
    ],
  };
  const gb = {
    search: async () => [
      {
        source: 'google',
        id: 'gb.1',
        isbn13: '9788075770813',
        isbns: ['9788075770813'],
        title: 'Hana',
        coverUrl: 'https://books.google.com/hana.jpg',
      },
    ],
  };

  const out = await lookupBookMetadata('Hana', { knihovny: kh, google: gb });
  assert.equal(out.results.length, 2);
  const first = out.results.find((r) => r.cnb === 'cnb002883522');
  const second = out.results.find((r) => r.cnb === 'cnb002999999');
  assert.ok(first);
  assert.equal(first.coverUrl, 'https://books.google.com/hana.jpg');
  assert.deepEqual(first.usedSources, ['knihovny', 'google']);
  assert.ok(second);
  assert.deepEqual(second.usedSources, ['knihovny']);
});

test('mergeBookMetadata vrátí isbn13 vždy jako řetězec nebo null, i když ho Open Library dá jako pole', () => {
  const merge = (isbn13) => mergeBookMetadata({ openLibrary: { title: 'Krakatit', isbn13 } }).isbn13;
  assert.equal(merge([]), null);
  assert.equal(merge(undefined), null);
  assert.equal(merge(['9788024606835', '9788074919404']), '9788024606835');
  assert.equal(merge('9788024606835'), '9788024606835');
  assert.equal(
    mergeBookMetadata({ openLibrary: { title: 'Krakatit', isbn13: [] }, apple: { isbn13: '9788024606835' } }).isbn13,
    '9788024606835',
  );
});
