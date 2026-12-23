// save_books a obnova ze zálohy proti skutečnému schématu.
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './harness.mjs';
import { buildJsonBackup } from '../../src/lib/exportLibrary.mjs';
import { parseBackup, planRestore, runRestore } from '../../src/lib/restoreBackup.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ISBN = '9788024606835';
let env;
before(async () => {
  env = await setup([A, B]);
});
beforeEach(() => env.db.exec('delete from public.books'));

/** Řádky přesně tak, jak je vrací PostgREST (JSON z databáze). */
const table = async (name, uid) =>
  (
    await env.as('authenticated', uid, () =>
      env.db.query(`select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') as rows from public.${name} t`)
    )
  ).rows[0].rows;
const library = async (uid = A) => ({ books: await table('books', uid), readings: await table('readings', uid), quotes: await table('book_quotes', uid) });
const backupOf = async (uid = A) => parseBackup(buildJsonBackup({ ...(await library(uid)), username: 'user1' }));
const restore = async (backup, uid = A) =>
  runRestore(planRestore(backup, await library(uid)).items, (items) => env.saveBooks(uid, items));
const strip = ({ books, readings, quotes }) => {
  const title = new Map(books.map((b) => [b.id, b.title]));
  const drop = ({ id, user_id, book_id, ...rest }) => ({ ...rest, ...(book_id && { book: title.get(book_id) }) });
  const sort = (rows) => rows.map((r) => JSON.stringify(drop(r))).sort();
  return { books: sort(books), readings: sort(readings), quotes: sort(quotes) };
};
const seed = () =>
  env.saveBooks(A, [
    {
      book: {
        source: 'knihovny', ol_work_key: 'OL1W', ol_edition_key: 'OL1M', isbn13: ISBN, cnb: 'cnb1', title: 'Saturnin',
        authors: ['Zdeněk Jirotka'], translator: 'Kdosi', publisher: 'Karolinum', publish_year: 2005, pages: 263,
        language: 'cze', format: 'audio', genres: ['humor'], tags: ['Oblíbené', 'a "b", c'], description: 'Popis\n2',
        cover_url: 'https://x.cz/1.jpg', series: 'S', series_index: 2.5, want_to_read: true, note: 'P', created_at: '2024-01-02T03:04:05.123456+00:00',
      },
      readings: [
        { status: 'finished', started_on: '2024-01-01', finished_on: '2024-01-20', date_precision: 'month', place: 'Kindle', rating: 9, note: 'N', created_at: '2024-02-02T03:04:05.654321+00:00' },
        { status: 'reading', started_on: '2024-05-01', progress_pages: 10, progress_pct: 4, created_at: '2024-05-02T00:00:00+00:00' },
      ],
      quotes: [
        { kind: 'quote', text: 'Citát', page: 5, created_at: '2024-05-03T00:00:00+00:00' },
        { kind: 'note', text: 'Poznámka', location: 80, created_at: '2024-05-04T00:00:00+00:00' },
      ],
    },
    { book: { title: 'Duna', authors: ['Frank Herbert'], created_at: '2024-03-01T00:00:00+00:00' } },
  ]);

test('save_books: výchozí hodnoty, pořadí ID a připojení čtení k existující knize', async () => {
  const { data: ids, error } = await env.saveBooks(A, [{ book: { title: 'Jedna' } }, { book: { title: 'Dvě', want_to_read: true } }]);
  assert.equal(error, null);
  const res = await env.saveBooks(A, [{ book_id: ids[1], readings: [{ status: 'reading' }], clear_want_to_read: true }]);
  assert.deepEqual(res.data, [ids[1]]);
  const { books, readings } = await library();
  assert.deepEqual(books.map((b) => [b.id, b.title, b.want_to_read, b.format, b.source]), [
    [ids[0], 'Jedna', false, 'print', 'manual'],
    [ids[1], 'Dvě', false, 'print', 'manual'],
  ]);
  assert.deepEqual([readings[0].book_id, readings[0].date_precision], [ids[1], 'day']);
});

test('save_books: chyba ve čtení vrátí zpět i knihu, příznak a celou dávku', async () => {
  const { data: [id] } = await env.saveBooks(A, [{ book: { title: 'Dřív', want_to_read: true }, readings: [{ status: 'reading' }] }]);
  const bad = await env.saveBooks(A, [{ book: { title: 'Dobrá' } }, { book: { title: 'Vadná' }, readings: [{ status: 'finished' }] }]);
  assert.equal(bad.error.code, '23514');
  const second = await env.saveBooks(A, [{ book_id: id, readings: [{ status: 'reading' }], clear_want_to_read: true }]);
  assert.equal(second.error.code, '23505');
  const { books, readings } = await library();
  assert.deepEqual(books.map((b) => [b.title, b.want_to_read]), [['Dřív', true]]);
  assert.equal(readings.length, 1);
});

test('save_books: cizí kniha je nedotknutelná, user_id ze vstupu neplatí a anon nesmí nic', async () => {
  const { data: [id] } = await env.saveBooks(A, [{ book: { title: 'Moje', want_to_read: true } }]);
  const res = await env.saveBooks(B, [{ book_id: id, readings: [{ status: 'reading' }], clear_want_to_read: true }]);
  assert.equal(res.error.code, '23503');
  await env.saveBooks(B, [{ book_id: id, clear_want_to_read: true }]);
  assert.equal((await library(A)).books[0].want_to_read, true);
  await env.saveBooks(B, [{ book: { title: 'Podvrh', user_id: A, id } }]);
  assert.deepEqual((await library(B)).books.map((b) => b.user_id), [B]);
  await env.as('anon', null, () => assert.rejects(env.db.query(`select public.save_books('[]')`), /permission denied/));
});

test('obnova do prázdné knihovny vrátí úplně všechno a opakování nic nepřidá', async () => {
  assert.equal((await seed()).error, null);
  const before = await library();
  // Každý sloupec musí být v zálohované knize vyplněný, jinak by test nový sloupec přehlédl.
  assert.deepEqual(Object.entries(before.books[0]).filter(([, v]) => v === null), []);
  const covered = Object.keys(before.readings[0]).filter((k) => before.readings.every((r) => r[k] === null));
  assert.deepEqual(covered, []);

  const backup = await backupOf();
  await env.db.exec('delete from public.books');
  assert.deepEqual(await restore(backup), { books: 2, readings: 2, quotes: 2, problems: [], stopped: null });
  assert.deepEqual(strip(await library()), strip(before));
  assert.equal(planRestore(backup, await library()).items.length, 0);
});

test('obnova nepřepíše úpravy po záloze, vrátí jen smazané', async () => {
  await seed();
  const backup = await backupOf();
  await env.db.exec(`
    update public.books set title = 'Saturnin 2', isbn13 = null, note = 'nová' where title = 'Saturnin';
    update public.readings set status = 'finished', finished_on = '2024-06-01' where status = 'reading';
    delete from public.readings where rating = 9;
    delete from public.book_quotes where kind = 'note';
    delete from public.books where title = 'Duna'`);
  const plan = planRestore(backup, await library());
  assert.deepEqual([plan.newBooks, plan.newReadings, plan.newQuotes, plan.existingBooks], [1, 1, 1, 1]);
  await restore(backup);
  const { books, readings } = await library();
  assert.deepEqual(books.map((b) => [b.title, b.note]), [['Saturnin 2', 'nová'], ['Duna', null]]);
  assert.deepEqual(readings.map((r) => r.finished_on).sort(), ['2024-01-20', '2024-06-01']);
});

test('kniha zadaná po ztrátě znovu se nezdvojí a rozečtená zůstane jen jednou', async () => {
  await seed();
  const backup = await backupOf();
  await env.db.exec('delete from public.books');
  await env.saveBooks(A, [
    { book: { title: 'Saturnin', isbn13: ISBN }, readings: [{ status: 'reading', started_on: '2025-01-01' }] },
    { book: { title: 'duna', authors: ['Herbert, Frank'] } },
  ]);
  const plan = planRestore(backup, await library());
  assert.deepEqual([plan.newBooks, plan.newReadings, plan.skipped], [0, 1, ['Saturnin']]);
  assert.deepEqual((await restore(backup)).problems, []);
  assert.equal((await library()).books.length, 2);
});

test('druhý výtisk se neschová za první a jiný formát je jiná kniha', async () => {
  await env.saveBooks(A, [
    { book: { title: 'Duna', created_at: '2024-01-01T00:00:00+00:00' } },
    { book: { title: 'Duna', created_at: '2024-01-02T00:00:00+00:00' } },
    { book: { title: 'Duna', format: 'audio', created_at: '2024-01-03T00:00:00+00:00' } },
  ]);
  const backup = await backupOf();
  await env.db.exec(`delete from public.books where created_at > '2024-01-01T12:00:00Z'`);
  assert.equal(planRestore(backup, await library()).newBooks, 2);
  await env.db.exec('delete from public.books');
  await env.saveBooks(A, [{ book: { title: 'Duna' } }]);
  assert.equal(planRestore(backup, await library()).newBooks, 2);
});

test('vadný záznam zdrží jen sebe, výpadek obnovu zastaví a jde na ni navázat', async () => {
  const books = Array.from({ length: 250 }, (_, i) => ({
    id: i + 1, title: `Kniha ${i}`, authors: [], format: 'print', pages: i === 130 ? -1 : 100,
    created_at: `2024-01-01T00:00:00.${String(i + 1).padStart(6, '0')}+00:00`,
  }));
  const backup = { books, readings: [] };
  let calls = 0;
  const flaky = (items) => (++calls === 2 ? Promise.reject(new TypeError('Failed to fetch')) : env.saveBooks(A, items));
  const first = await runRestore(planRestore(backup, await library()).items, flaky);
  assert.equal(first.books, 100);
  assert.match(first.stopped, /spojit se serverem/);

  const second = await restore(backup);
  assert.equal(second.books, 149);
  assert.deepEqual(second.problems.map((p) => p.title), ['Kniha 130']);
  assert.equal(second.stopped, null);
  assert.equal((await library()).books.length, 249);
});

test('odhlášení nebo chybějící funkce neskončí stovkou stejných chyb', async () => {
  let calls = 0;
  const res = await runRestore(
    [{ title: 'A', item: { book: {}, readings: [] } }, { title: 'B', item: { book: {}, readings: [] } }],
    async () => (calls++, { error: { code: 'PGRST202', message: 'x' } })
  );
  assert.equal(calls, 1);
  assert.match(res.stopped, /PGRST202/);
});

test('parseBackup odmítne cizí, poškozený a novější soubor', () => {
  const file = (over) => JSON.stringify({ app: 'knihoteka', schemaVersion: 1, books: [], readings: [], ...over });
  assert.equal(parseBackup(file()).books.length, 0);
  assert.throws(() => parseBackup('Title,Author'), /platná záloha/);
  assert.throws(() => parseBackup('null'), /není záloha/);
  assert.throws(() => parseBackup(file({ app: 'filmoteka' })), /není záloha/);
  assert.throws(() => parseBackup(file({ schemaVersion: 2 })), /novější/);
  assert.throws(() => parseBackup(file({ counts: { books: 5, readings: 0 } })), /poškozená/);
  assert.throws(() => parseBackup(file({ books: [null] })), /poškozená/);
  assert.throws(() => parseBackup(file({ quotes: [{}] })), /poškozená/);
  assert.throws(() => parseBackup(file({ goals: [{ year: '2026' }] })), /poškozená/);
  assert.deepEqual([parseBackup(file()).quotes, parseBackup(file()).goals], [[], []]);
  assert.equal(parseBackup(file({ readings: Array.from({ length: 1000 }, () => ({})) })).maybeTruncated, true);
});

test('cíl ze zálohy nepřepíše ten nastavený', () => {
  const goals = [{ user_id: B, year: 2025, target: 10 }, { user_id: B, year: 2026, target: 20 }];
  const library = { books: [], readings: [], goals: [{ user_id: A, year: 2026, target: 30 }] };
  assert.deepEqual(planRestore({ books: [], readings: [], goals }, library).goals, [{ year: 2025, target: 10 }]);
});

test('migrace jdou spustit znovu', async () => {
  for (const f of ['0006_save_books.sql', '0008_quotes_goals.sql']) {
    await env.db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  }
});
