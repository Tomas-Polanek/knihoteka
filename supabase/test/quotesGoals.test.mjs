// Přístup k citátům a ročním cílům: každý jen ke svým, anonym k ničemu.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
let env;
let bookId;
before(async () => {
  env = await setup([A, B]);
  ({ data: [bookId] } = await env.saveBooks(A, [
    { book: { title: 'Duna' }, quotes: [{ text: 'Citát', user_id: B }] },
  ]));
});
const run = (uid, sql, params) => env.as(uid ? 'authenticated' : 'anon', uid, () => env.db.query(sql, params));

test('citáty: cizí nejdou číst, měnit ani přidat k cizí knize', async () => {
  assert.equal((await run(A, 'select * from public.book_quotes')).rows[0].user_id, A);
  assert.equal((await run(B, 'select * from public.book_quotes')).rows.length, 0);
  assert.equal((await run(B, `update public.book_quotes set text = 'x'`)).affectedRows, 0);
  assert.equal((await run(B, 'delete from public.book_quotes')).affectedRows, 0);
  await assert.rejects(run(B, `insert into public.book_quotes (book_id, text) values ($1, 'x')`, [bookId]), /foreign key/);
  await assert.rejects(run(B, `insert into public.book_quotes (user_id, book_id, text) values ($1, $2, 'x')`, [A, bookId]), /row-level security/);
  await assert.rejects(run(A, `update public.book_quotes set book_id = 1`), /permission denied/);
  await assert.rejects(run(null, 'select * from public.book_quotes'), /permission denied/);
});

test('citáty: stejný text jen jednou, prázdný ne, se smazanou knihou zmizí', async () => {
  const add = (text, kind = 'quote') => run(A, 'insert into public.book_quotes (book_id, text, kind) values ($1, $2, $3)', [bookId, text, kind]);
  await assert.rejects(add('Citát'), /book_quotes_text_uq/);
  await add('Citát', 'note');
  await assert.rejects(add(''), /check constraint/);
  await run(A, 'delete from public.books');
  assert.equal((await env.db.query('select * from public.book_quotes')).rows.length, 0);
});

test('cíle: jeden na rok, jen vlastní a v mezích', async () => {
  const upsert = (uid, year, target) =>
    run(uid, `insert into public.reading_goals (year, target) values ($1, $2)
      on conflict (user_id, year) do update set year = excluded.year, target = excluded.target`, [year, target]);
  await upsert(A, 2026, 20);
  await upsert(A, 2026, 25);
  await upsert(B, 2026, 5);
  assert.deepEqual((await run(A, 'select year, target from public.reading_goals')).rows, [{ year: 2026, target: 25 }]);
  await assert.rejects(upsert(A, 2026, 0), /check constraint/);
  await assert.rejects(run(B, `insert into public.reading_goals (user_id, year, target) values ($1, 2027, 1)`, [A]), /row-level security/);
  await assert.rejects(run(null, 'select * from public.reading_goals'), /permission denied/);
});
