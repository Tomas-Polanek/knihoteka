import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogSearch } from './catalogSearch.mjs';
import { rankCandidates } from '../../prototype/src/aggregate.mjs';
import { createKnihovnyClient } from '../../prototype/src/knihovny.mjs';

const book = (title, authors = [], o = {}) => ({ title, authors, languages: [], isbns: [], isbn13: null, coverUrl: null, ...o });
const none = { apple: [], google: [], openLibrary: [] };
const knihovny = (o) => ({ search: async () => [], lookupIsbn: async () => null, ...o });
const titles = (list) => list.map((b) => b.title);

test('Knihovny.cz z prohlížeče se sloučí s výsledky serveru, server dostane jeden dotaz', async () => {
  let calls = 0;
  const search = createCatalogSearch({
    knihovny: knihovny({ search: async () => [book('Duna', ['Frank Herbert'], { isbn13: '9788025700000', isbns: ['9788025700000'], pages: 600 })] }),
    fetchServer: async () => {
      calls++;
      return { sources: { ...none, google: [book('Duna', ['Frank Herbert'], { isbn13: '9788025700000', coverUrl: 'https://x/o.jpg' })] }, errors: {} };
    },
  });
  const { results, errors } = await search('Duna', 8);
  assert.equal(calls, 1);
  assert.deepEqual(errors, {});
  assert.equal(results.length, 1);
  assert.equal(results[0].pages, 600);
  assert.equal(results[0].coverUrl, 'https://x/o.jpg');
  assert.deepEqual(results[0].usedSources, ['knihovny', 'google']);
});

test('ISBN známé jen Knihovnám.cz dostane obálku dohledanou podle názvu', async () => {
  const search = createCatalogSearch({
    knihovny: knihovny({ lookupIsbn: async () => book('Šikmý kostel', ['Karin Lednická']) }),
    fetchServer: async (q) =>
      q === '9788088362166'
        ? { sources: { apple: null, google: null, openLibrary: null }, errors: {} }
        : { sources: { ...none, apple: [book('Šikmý kostel', ['Karin Lednická'], { coverUrl: 'https://x/k.jpg' })] }, errors: {} },
  });
  const { results } = await search('9788088362166', 8);
  assert.equal(results[0].coverUrl, 'https://x/k.jpg');
});

test('výpadek jedné strany nechá výsledky druhé, bez výsledků je vidět chyba serveru', async () => {
  const fail = async () => { throw new Error('Přihlas se pro vyhledávání knih.'); };
  const found = createCatalogSearch({ knihovny: knihovny({ search: async () => [book('Duna')] }), fetchServer: fail });
  const res = await found('Duna', 8);
  assert.deepEqual(titles(res.results), ['Duna']);
  assert.deepEqual(Object.keys(res.errors), ['apple', 'google', 'openLibrary', 'hardcover']);

  await assert.rejects(createCatalogSearch({ knihovny: knihovny(), fetchServer: fail })('Duna', 8), /Přihlas se/);

  const noLibrary = createCatalogSearch({
    knihovny: knihovny({ search: async () => { throw new Error('HTTP 418'); } }),
    fetchServer: async () => ({ sources: { ...none, apple: [book('Duna')] }, errors: { google: 'HTTP 429' } }),
  });
  const partial = await noLibrary('Duna', 8);
  assert.deepEqual(titles(partial.results), ['Duna']);
  assert.deepEqual(Object.keys(partial.errors).sort(), ['google', 'knihovny']);
});

const cand = (title, authors, languages = ['en'], isbn13 = title) => ({ title, authors, languages, isbn13, coverUrl: null, usedSources: ['google'] });

test('řazení: přesná shoda první, výtahy dolů, nesouvisející pryč, český překlad zůstane', () => {
  const ranked = rankCandidates('Iron Flame', [
    cand('Marťanská kronika', ['Ray Bradbury'], ['cs']),
    cand('Summary of Iron Flame', ['Simple Read']),
    cand('Železný plamen', ['Rebecca Yarros'], ['cs']),
    cand('Onyx Storm', ['Rebecca Yarros']),
    cand('Iron Flame', ['Rebecca Yarros']),
  ]);
  assert.deepEqual(titles(ranked), ['Iron Flame', 'Summary of Iron Flame', 'Železný plamen']);
});

test('řazení: název s autorem, diakritika a opakovaná e-kniha bez ISBN', () => {
  assert.deepEqual(
    titles(rankCandidates('sikmy kostel lednicka', [cand('Kostel', ['Josef Cibulka']), cand('Šikmý kostel: románová kronika', ['Karin Lednická'], ['Czech'])])),
    ['Šikmý kostel: románová kronika']
  );
  const twice = [cand('Zaklínač V', ['A. Sapkowski'], [], null), cand('Zaklínač V', ['A. Sapkowski'], [], null)];
  assert.equal(rankCandidates('zaklínač', twice).length, 1);
  const unrelated = [cand('Něco', ['Kdosi'])];
  assert.equal(rankCandidates('úplně jiný dotaz', unrelated), unrelated);
});

test('Knihovny.cz z prohlížeče neposílá vlastní User-Agent', async () => {
  let headers;
  const client = createKnihovnyClient({
    userAgent: null,
    fetchImpl: async (_url, init) => ((headers = init.headers), Response.json({ records: [] })),
  });
  await client.lookupIsbn('9788088362166');
  assert.deepEqual(headers, { Accept: 'application/json' });
});

test('Knihovny.cz: u výsledků s českým filtrem se doplní jazyk, bez filtru zůstane neznámý', async () => {
  const run = (emptyCzech) =>
    createKnihovnyClient({
      sleep: async () => {},
      fetchImpl: async (url) =>
        Response.json({ records: emptyCzech && url.includes('Czech') ? [] : [{ title: 'Duna', languages: [] }] }),
    }).search('Duna');
  assert.deepEqual((await run(false))[0].languages, ['Czech']);
  assert.deepEqual((await run(true))[0].languages, []);
});

test('kniha bez ISBN dostane obálku ze stejné knihy v Apple Books a nezdvojí se', async () => {
  const search = createCatalogSearch({
    knihovny: knihovny({ search: async () => [book('Krakatit', ['Karel Čapek'], { pages: 300, languages: ['Czech'] })] }),
    fetchServer: async () => ({ sources: { ...none, apple: [book('Krakatit', ['Karel Čapek'], { coverUrl: 'https://x/k.jpg' })] }, errors: {} }),
  });
  const { results } = await search('Krakatit', 8);
  assert.equal(results.length, 1);
  assert.deepEqual([results[0].pages, results[0].coverUrl, results[0].languages], [300, 'https://x/k.jpg', ['Czech']]);
});
