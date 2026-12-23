import test from 'node:test';
import assert from 'node:assert/strict';
import { createHardcoverClient } from '../src/hardcover.mjs';
import { lookupBookMetadata } from '../src/aggregate.mjs';

const doc = (o) => ({
  title: 'Dune', author_names: ['Frank Herbert'], release_year: 1965, pages: 612, slug: 'dune',
  image: { url: 'https://assets.hardcover.app/dune.jpg' }, genres: ['Science fiction'], description: 'Arrakis.',
  isbns: ['9780441172719', '9788025700006'], featured_series: { series: { name: 'Dune' }, position: 1 }, ...o,
});
const reply = (docs, editions) => Response.json({ data: { search: { error: null, results: { hits: docs.map((document) => ({ document })) } }, editions } });
const client = (fetchImpl, o) => createHardcoverClient({ token: 'Bearer tajny-token', fetchImpl, ...o });
const other = (list) => ({ search: async () => list, lookupIsbn: async () => null });
const book = (title, o) => ({ title, authors: ['Frank Herbert'], isbn13: null, isbns: [], languages: [], ...o });

test('hledání: token v hlavičce bez zdvojeného Bearer, série a obálka, dílo je bez ISBN', async () => {
  let sent;
  const hc = client(async (_u, init) => ((sent = init), reply([doc(), doc({ title: 'Dune Messiah', image: {}, featured_series: {} })])));
  const [a, b] = await hc.search('dune', { limit: 8 });
  assert.equal(sent.headers.Authorization, 'Bearer tajny-token');
  assert.deepEqual(JSON.parse(sent.body).variables, { q: 'dune', n: 8 });
  assert.deepEqual([a.series, a.seriesIndex, a.coverUrl, a.isbn13], ['Dune', 1, 'https://assets.hardcover.app/dune.jpg', null]);
  assert.deepEqual([b.series, b.seriesIndex, b.coverUrl], [null, null, null]);
});

test('ISBN: údaje jsou z přesného vydání, série z díla', async () => {
  const edition = { title: 'Dune', subtitle: null, pages: 896, release_year: 2005, cached_image: {}, language: { language: 'English' }, publisher: { name: 'Ace' },
    cached_contributors: [{ author: { name: 'Frank Herbert' }, contribution: null }, { author: { name: 'Hlas' }, contribution: 'Narrator' }] };
  const r = await client(async () => reply([doc()], [edition])).lookupIsbn('0441172717');
  assert.deepEqual([r.isbn13, r.pages, r.publishYear, r.publishers, r.languages, r.authors, r.series], ['9780441172719', 896, 2005, ['Ace'], ['English'], ['Frank Herbert'], 'Dune']);
  assert.equal(await client(async () => reply([doc()], [])).lookupIsbn('9780441172719'), null);
});

test('po 429 se do uplynutí limitu neptá znovu a chyba neprozradí token', async () => {
  let calls = 0;
  let time = 0;
  const hc = client(async () => (calls++, calls === 1 ? new Response('', { status: 429, headers: { 'retry-after': '30' } }) : reply([doc()])), { now: () => time });
  await assert.rejects(hc.search('dune'), /429/);
  await assert.rejects(hc.search('dune'), /limit/);
  assert.equal(calls, 1);
  time = 31000;
  assert.equal((await hc.search('dune')).length, 1);
  await assert.rejects(client(async () => { throw new Error('tajny-token'); }).search('x'), (e) => !e.message.includes('tajny'));
  await assert.rejects(client(async () => Response.json({ errors: [{ message: 'tajny-token' }] })).search('x'), (e) => !e.message.includes('tajny'));
});

test('sloučení: doplní vydání stejného díla, nepřipojí jiný díl ani překlad podle ISBN', async () => {
  const { results } = await lookupBookMetadata('dune herbert', {
    hardcover: client(async () => reply([doc(), doc({ title: 'Dune Messiah', slug: 'm', featured_series: { series: { name: 'Dune' }, position: 2 } })])),
    google: other([book('Dune', { isbn13: '9780441172719', isbns: ['9780441172719'] }), book('Dune: Deluxe Edition', { isbn13: '9780593098233', isbns: ['9780593098233'], pages: 700 })]),
    knihovny: other([book('Duna', { isbn13: '9788025700006', isbns: ['9788025700006'], languages: ['Czech'] })]),
  });
  const by = (t) => results.find((r) => r.title === t);
  assert.equal(results.length, 4);
  assert.deepEqual([by('Dune').seriesIndex, by('Dune').pages, by('Dune').usedSources], [1, null, ['google', 'hardcover']]);
  assert.deepEqual([by('Dune: Deluxe Edition').seriesIndex, by('Dune: Deluxe Edition').pages], [1, 700]);
  assert.deepEqual([by('Duna').series, by('Duna').coverUrl], [null, null]);
  assert.deepEqual([by('Dune Messiah').seriesIndex, by('Dune Messiah').usedSources], [2, ['hardcover']]);
});

test('česká kniha stejného názvu nedostane anglický popis ani žánry', async () => {
  const { results } = await lookupBookMetadata('R.U.R.', {
    hardcover: client(async () => reply([doc({ title: 'R.U.R.', author_names: ['Karel Čapek'], featured_series: {} })])),
    knihovny: other([book('R.U.R.', { authors: ['Karel Čapek'], languages: ['Czech'] })]),
  });
  assert.equal(results.length, 1);
  assert.deepEqual([results[0].description, results[0].subjects], [null, []]);
});
