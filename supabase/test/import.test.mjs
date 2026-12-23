// Import knihy proti skutečnému schématu: ztracená čtení, kolize ISBN a opakování.
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';
import { importBook, planReading } from '../../src/lib/importBook.mjs';

const U = '11111111-1111-4111-8111-111111111111';
const ISBN = '9788024606835';
const OPTIONS = { enrich: true, defaultFormat: 'ebook', unknownAs: 'none', undatedYear: null };
let env;

before(async () => {
  env = await setup([U]);
});
beforeEach(() => env.db.exec('delete from public.books'));

const db = (over = {}) => ({
  search: async () => [],
  save: (book, readings, quotes) => env.saveBooks(U, [{ book, readings, quotes }]),
  ...over,
});

const item = (over = {}) => ({
  id: '1', title: 'Duna', authors: ['Frank Herbert'], isbn13: null, publisher: null, publishYear: null,
  pages: null, status: 'finished', statusKnown: true, wantToRead: false, startedOn: null,
  finishedOn: '2024-11-15', rating: 8, note: 'Skvělá', format: null, place: null, ...over,
});
const candidate = (over = {}) => ({
  title: 'Duna', authors: ['Frank Herbert'], isbn13: ISBN, usedSources: ['knihovny'], publishers: ['Baronet'],
  subjects: ['sci-fi'], description: 'Popis', coverUrl: 'https://x.cz/1.jpg', pages: 600, publishYear: 2006,
  cnb: null, workKey: null, editionKey: null, ...over,
});
const rows = async (table) => (await env.db.query(`select * from public.${table} order by id`)).rows;

test('uloží knihu i čtení a doplní údaje jen od stejné knihy', async () => {
  const search = async () => [candidate({ title: 'Duna: Mesiáš', isbn13: '9788027508112' }), candidate()];
  const res = await importBook(item(), OPTIONS, db({ search }));
  assert.deepEqual(res, { outcome: 'imported', enriched: true });
  const [book] = await rows('books');
  assert.equal(book.isbn13, ISBN);
  assert.equal(book.pages, 600);
  const [reading] = await rows('readings');
  assert.equal(reading.rating, 8);
  assert.equal(reading.note, 'Skvělá');
  assert.equal(reading.place, null);
});

test('cizí první výsledek knihu nezmění', async () => {
  const search = async () => [candidate({ title: 'Úplně jiná kniha', authors: ['Někdo Jiný'] })];
  assert.deepEqual(await importBook(item(), OPTIONS, db({ search })), { outcome: 'imported', enriched: false });
  const [book] = await rows('books');
  assert.equal(book.isbn13, null);
  assert.equal(book.cover_url, null);
  assert.equal(book.source, 'manual');
});

test('ISBN náhodného vydání jen z Open Library se nepřevezme', async () => {
  const search = async () => [candidate({ usedSources: ['openlibrary'] })];
  await importBook(item(), OPTIONS, db({ search }));
  assert.equal((await rows('books'))[0].isbn13, null);
});

test('výpadek se ohlásí, nic nezůstane napůl a import jde zopakovat', async () => {
  const save = async () => ({ error: new TypeError('Failed to fetch') });
  const res = await importBook(item(), OPTIONS, db({ save }));
  assert.equal(res.outcome, 'failed');
  assert.match(res.error, /Výpadek připojení/);

  assert.equal((await importBook(item(), OPTIONS, db())).outcome, 'imported');
  assert.equal((await rows('readings')).length, 1);
});

test('kniha mimo povolený rozsah se ohlásí česky a neuloží se', async () => {
  const res = await importBook(item({ publishYear: 900 }), OPTIONS, db());
  assert.equal(res.outcome, 'failed');
  assert.match(res.error, /Údaje knihy/);
  assert.equal((await rows('books')).length, 0);
});

test('datum v budoucnosti nevloží ani knihu', async () => {
  const res = await importBook(item({ finishedOn: '2999-01-01' }), OPTIONS, db());
  assert.equal(res.outcome, 'failed');
  assert.equal((await rows('books')).length, 0);
});

test('dohledané ISBN jiné knihy nevyřadí knihu jako duplicitu, vlastní ISBN ano', async () => {
  await importBook(item({ title: 'Saturnin', isbn13: ISBN }), OPTIONS, db());
  const search = async () => [candidate()];
  assert.equal((await importBook(item(), OPTIONS, db({ search }))).outcome, 'imported');
  assert.equal((await importBook(item({ isbn13: ISBN }), OPTIONS, db())).outcome, 'duplicate');
  assert.deepEqual((await rows('books')).map((b) => b.isbn13), [ISBN, null]);
});

test('výpadek katalogů import neblokuje', async () => {
  const search = async () => {
    throw new Error('503');
  };
  assert.equal((await importBook(item(), OPTIONS, db({ search }))).outcome, 'imported');
});

test('dočtená kniha bez data nedostane vymyšlený rok a hodnocení se neztratí', async () => {
  await importBook(item({ finishedOn: null }), OPTIONS, db());
  assert.equal((await rows('readings')).length, 0);
  assert.match((await rows('books'))[0].note, /Skvělá[\s\S]*8\/10/);

  await importBook(item({ finishedOn: null }), { ...OPTIONS, undatedYear: 2019 }, db());
  const [r] = await rows('readings');
  assert.equal(r.date_precision, 'year');
  assert.equal(new Date(r.finished_on).getFullYear(), 2019);
});

test('planReading: o knize s výpiskem rozhoduje uživatel a jediný den není délka čtení', () => {
  const clip = item({ status: 'none', statusKnown: false, startedOn: '2024-11-15' });
  assert.equal(planReading(clip), null);
  assert.deepEqual(planReading(clip, { unknownAs: 'finished' }), {
    status: 'finished', started_on: null, finished_on: '2024-11-15', date_precision: 'day',
  });
  assert.equal(planReading(item({ startedOn: '2024-11-01' })).started_on, '2024-11-01');
});

test('výpisky z Kindle se uloží s knihou a opakovaný import je nezdvojí', async () => {
  const quotes = [
    { kind: 'quote', text: 'Strach zabíjí myšlení.', page: 12, location: 180 },
    { kind: 'note', text: 'Strach', page: null, location: 184 },
  ];
  assert.equal((await importBook(item({ quotes }), OPTIONS, db())).outcome, 'imported');
  const [book] = await rows('books');
  const again = [...quotes, { kind: 'quote', text: 'Nový', page: null, location: null }];
  assert.equal((await env.saveBooks(U, [{ book_id: book.id, quotes: again }])).error, null);
  assert.deepEqual((await rows('book_quotes')).map((q) => [q.kind, q.text, q.page, q.location, q.user_id]), [
    ['quote', 'Strach zabíjí myšlení.', 12, 180, U],
    ['note', 'Strach', null, 184, U],
    ['quote', 'Nový', null, null, U],
  ]);
});
