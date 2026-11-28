// Offline testy klienta Knihovny.cz nad zachycenými reálnými odpověďmi z API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createKnihovnyClient,
  KnihovnyError,
  KNIHOVNY_BASE,
  normalizeKnihovnyRecord,
} from '../src/knihovny.mjs';

function loadFixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/knihovny/${name}`, import.meta.url), 'utf8'));
}

const fxSearchHana = loadFixture('search-hana.json');
const fxSearchListopad = loadFixture('search-listopad.json');
const fxIsbnSaturnin = loadFixture('isbn-9788024606835.json');
const fxIsbnHana = loadFixture('isbn-9788074919404.json');
const fxEmpty = loadFixture('empty.json');

function createFakeFetch(overrides = new Map()) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, headers: init?.headers });
    const parsed = new URL(url);
    const lookfor = parsed.searchParams.get('lookfor');
    const filters = parsed.searchParams.getAll('filter[]');
    const hasCzech = filters.some((f) => f.includes('language:"Czech"'));

    if (overrides.has(parsed.pathname + parsed.search)) {
      const ov = overrides.get(parsed.pathname + parsed.search);
      return { ok: ov.status < 400, status: ov.status, json: async () => ov.body };
    }
    if (overrides.has(lookfor)) {
      const ov = overrides.get(lookfor);
      return typeof ov === 'function' ? ov(parsed) : { ok: ov.status < 400, status: ov.status, json: async () => ov.body };
    }

    if (parsed.pathname === '/api/v1/record') {
      const id = parsed.searchParams.get('id');
      if (id === 'mkor.222365') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ resultCount: 1, records: [fxIsbnHana.body.records[0]], status: 'OK' }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ resultCount: 0, records: [], status: 'OK' }) };
    }

    if (lookfor === '9788024606835') return { ok: true, status: 200, json: async () => fxIsbnSaturnin.body };
    if (lookfor === '9788074919404') return { ok: true, status: 200, json: async () => fxIsbnHana.body };
    if (lookfor === '9789999999999') return { ok: true, status: 200, json: async () => fxEmpty.body };
    if (lookfor === 'Hana Mornštajnová' && hasCzech) return { ok: true, status: 200, json: async () => fxSearchHana.body };
    if (lookfor === 'Listopád Mornštajnová' && hasCzech) return { ok: true, status: 200, json: async () => fxSearchListopad.body };

    return { ok: true, status: 200, json: async () => fxEmpty.body };
  };
  return { impl, calls };
}

const noWait = { sleep: async () => {} };

test('lookupIsbn normalizuje český záznam z Knihovny.cz včetně cnb, subjects, summary a stran', async () => {
  const { impl } = createFakeFetch();
  const kh = createKnihovnyClient({ fetchImpl: impl, ...noWait });
  const book = await kh.lookupIsbn('978-80-7491-940-4');

  assert.equal(book.source, 'knihovny');
  assert.equal(book.id, 'mkor.222365');
  assert.equal(book.isbn13, '9788074919404');
  assert.equal(book.cnb, 'cnb002883522');
  assert.equal(book.title, 'Hana');
  assert.deepEqual(book.authors, ['Alena Mornštajnová']);
  assert.deepEqual(book.publishers, ['Host']);
  assert.equal(book.publishYear, 2017);
  assert.equal(book.pages, 306);
  assert.deepEqual(book.subjects, ['skutečné příběhy', 'romány pro ženy', 'psychologické romány']);
  assert.match(book.description, /Je zima roku 1954/);
  assert.equal(book.coverUrl, null);
});

test('lookupIsbn přijme ISBN-10 a najde shodu i když Knihovny.cz vrací v isbns jen ISBN-10 (Saturnin)', async () => {
  const { impl } = createFakeFetch();
  const kh = createKnihovnyClient({ fetchImpl: impl, ...noWait });
  const book = await kh.lookupIsbn('80-246-0683-6');

  assert.equal(book.isbn13, '9788024606835');
  assert.equal(book.title, 'Saturnin');
  assert.deepEqual(book.authors, ['Zdeněk Jirotka']);
  assert.equal(book.pages, 263);
  assert.equal(book.publishYear, 2003);
  assert.deepEqual(book.subjects, ['humoristické romány', 'angličtina']);
  assert.match(book.description, /Nutno říci, že Saturnin je fenomén/);
});

test('lookupIsbn odmítne falešnou shodu jiného ISBN (např. 9780000000002 -> cizí kniha) a vrátí null', async () => {
  const { impl } = createFakeFetch(
    new Map([
      [
        '9780000000002',
        {
          status: 200,
          body: {
            resultCount: 1,
            records: [
              {
                id: 'nkp.fake',
                title: 'Nějaká jiná kniha',
                isbns: ['978-80-7027-315-9'],
              },
            ],
            status: 'OK',
          },
        },
      ],
    ]),
  );
  const kh = createKnihovnyClient({ fetchImpl: impl, ...noWait });
  assert.equal(await kh.lookupIsbn('9780000000002'), null);
  assert.equal(await kh.lookupIsbn('9788000000008'), null);
  await assert.rejects(kh.lookupIsbn('9789999999999'), RangeError);
  await assert.rejects(kh.lookupIsbn('neplatne-isbn'), RangeError);
});

test('normalizeKnihovnyRecord ošetří okrajové tvary polí (authors [], závorky u ISBN, strany, recordPage, cnb)', () => {
  // První záznam ze search-hana.json má authors.primary = [] a bez cnb
  const firstFromFixture = normalizeKnihovnyRecord(fxSearchHana.body.records[0]);
  assert.deepEqual(firstFromFixture.authors, []);
  assert.equal(firstFromFixture.cnb, null);
  assert.equal(firstFromFixture.pages, 13);
  assert.equal(firstFromFixture.description, null);

  // Vlastní okrajové vstupy: poznámka v ISBN, relativní recordPage, cnb jako pole, "247 s. : il.", "1 online zdroj (310 stran)"
  const custom = normalizeKnihovnyRecord({
    id: 'mkor.222365',
    title: 'Kafe a cigárko',
    authors: { primary: { 'Marie Formanová, 1978-': [] } },
    isbns: ['80-86207-66-8 (váz.)'],
    cnb: ['cnb001234567'],
    physicalDescriptions: ['247 s. : il. (převážně barev.)'],
    subjects: [['české fejetony', 'humor'], ['české fejetony']],
    summary: ['Anotace 1', 'Anotace 1', 'Anotace 2'],
    recordPage: '/Record/mkor.222365',
  });
  assert.deepEqual(custom.isbns, ['9788086207667']);
  assert.equal(custom.isbn13, '9788086207667');
  assert.equal(custom.cnb, 'cnb001234567');
  assert.equal(custom.pages, 247);
  assert.deepEqual(custom.authors, ['Marie Formanová']);
  assert.deepEqual(custom.subjects, ['české fejetony', 'humor']);
  assert.equal(custom.description, 'Anotace 1\n\nAnotace 2');
  assert.equal(custom.url, `${KNIHOVNY_BASE}/Record/mkor.222365`);

  const ebook = normalizeKnihovnyRecord({
    title: 'Hana e-kniha',
    physicalDescriptions: ['1 online zdroj (310 stran)'],
  });
  assert.equal(ebook.pages, 310);
  assert.equal(ebook.url, null);
});

test('search preferuje language:"Czech" a při 0 výsledcích provede fallback bez jazykového filtru', async () => {
  const { impl, calls } = createFakeFetch(
    new Map([
      [
        'Clean Code Martin',
        (parsed) => {
          const hasCzech = parsed.searchParams.getAll('filter[]').some((f) => f.includes('language:"Czech"'));
          if (hasCzech) return { ok: true, status: 200, json: async () => fxEmpty.body };
          return {
            ok: true,
            status: 200,
            json: async () => ({
              resultCount: 1,
              records: [{ id: 'nkp.cc', title: 'Clean Code', isbns: ['9780132350884'], authors: { primary: { 'Robert C. Martin': [] } } }],
              status: 'OK',
            }),
          };
        },
      ],
    ]),
  );
  const kh = createKnihovnyClient({ fetchImpl: impl, ...noWait });

  const czechRes = await kh.search('Hana Mornštajnová');
  assert.equal(czechRes.length, 5);
  assert.equal(calls.length, 1);

  const fallbackRes = await kh.search('Clean Code Martin');
  assert.equal(fallbackRes.length, 1);
  assert.equal(fallbackRes[0].title, 'Clean Code');
  assert.equal(calls.length, 3); // 1 Czech (0 hitů) + 1 fallback bez language

  const noFallback = await kh.search('Clean Code Martin', { fallbackWithoutLang: false });
  assert.equal(noFallback.length, 0);
});

test('getRecord načte detail záznamu podle ID', async () => {
  const { impl } = createFakeFetch();
  const kh = createKnihovnyClient({ fetchImpl: impl, ...noWait });
  const rec = await kh.getRecord('mkor.222365');
  assert.equal(rec.id, 'mkor.222365');
  assert.equal(rec.title, 'Hana');
  assert.equal(await kh.getRecord('neexistuje'), null);
});

test('cache a HTTP chyby Knihovny.cz (403/503)', async () => {
  const { impl, calls } = createFakeFetch();
  let t = 10_000;
  const kh = createKnihovnyClient({ fetchImpl: impl, now: () => t, cacheTtlMs: 60_000, ...noWait });
  await kh.lookupIsbn('9788074919404');
  await kh.lookupIsbn('9788074919404');
  assert.equal(calls.length, 1);
  assert.equal(kh.stats.cacheHits, 1);
  t += 61_000;
  await kh.lookupIsbn('9788074919404');
  assert.equal(calls.length, 2);

  const errClient = createKnihovnyClient({
    fetchImpl: async () => ({ ok: false, status: 503 }),
    ...noWait,
  });
  await assert.rejects(errClient.search('Hana'), (e) => e instanceof KnihovnyError && e.status === 503);
});

test('normalizeKnihovnyRecord očistí tečku i roli v závorce u autora a prázdné cnb vrátí jako null', () => {
  const rec = normalizeKnihovnyRecord({
    id: 'nkp.edge1',
    title: 'Hamlet',
    authors: {
      primary: [
        'Shakespeare, William, 1564-1616.',
        'Dyk, Viktor, 1877-1931 (autor)',
        'Novák, Jan (překladatel)',
      ],
    },
    cnb: '',
  });
  assert.deepEqual(rec.authors, ['Shakespeare, William', 'Dyk, Viktor', 'Novák, Jan']);
  assert.equal(rec.cnb, null);

  const recWs = normalizeKnihovnyRecord({
    id: 'nkp.edge2',
    title: 'Test',
    cnb: ['   ', '  '],
  });
  assert.equal(recWs.cnb, null);
});
