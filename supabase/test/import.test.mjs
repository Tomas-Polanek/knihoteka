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

async function insert(table, row) {
  const cols = Object.keys(row);
  try {
    const res = await env.as('authenticated', U, () =>
      env.db.query(
        `insert into public.${table} (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning id`,
        Object.values(row)
      )
    );
    return { data: res.rows[0], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

const db = (over = {}) => ({
  search: async () => [],
  insertBook: (b) => insert('books', b),
  insertReading: (r) => insert('readings', r),
  deleteBook: async (id) => {
    await env.as('authenticated', U, () => env.db.query('delete from public.books where id = $1', [id]));
    return { error: null };
  },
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

test('neuložené čtení se ohlásí, kniha nezůstane napůl a import jde zopakovat', async () => {
  const insertReading = async () => ({ error: new TypeError('Failed to fetch') });
  const res = await importBook(item(), OPTIONS, db({ insertReading }));
  assert.equal(res.outcome, 'failed');
  assert.match(res.error, /Výpadek připojení/);
  assert.equal((await rows('books')).length, 0);

  assert.equal((await importBook(item(), OPTIONS, db())).outcome, 'imported');
  assert.equal((await rows('readings')).length, 1);
});

test('když nejde vrátit ani kniha, uživatel se to dozví', async () => {
  const fail = async () => ({ error: new TypeError('Failed to fetch') });
  const res = await importBook(item(), OPTIONS, db({ insertReading: fail, deleteBook: fail }));
  assert.equal(res.outcome, 'partial');
  assert.match(res.error, /bez čtení/);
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
