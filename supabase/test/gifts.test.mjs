// Přístup k dárku: příjemce jen k vlastnímu, anonym k ničemu.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './harness.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
let env;
before(async () => {
  env = await setup([A, B]);
});
const run = (uid, sql, params) => env.as(uid ? 'authenticated' : 'anon', uid, () => env.db.query(sql, params));
const save = (uid, letter, from = 'Táta', to = 'Žofie') =>
  run(uid, `insert into public.gifts (from_name, to_name, letter, opened_at) values ($1, $2, $3, null)
    on conflict (user_id) do update set from_name = excluded.from_name, to_name = excluded.to_name,
      letter = excluded.letter, opened_at = excluded.opened_at`, [from, to, letter]);

test('dárek: nová příprava ho přepíše a vrátí do nerozbaleného stavu', async () => {
  await save(A, 'První');
  assert.equal((await run(A, 'update public.gifts set opened_at = now() where opened_at is null')).affectedRows, 1);
  await save(A, 'Druhý\nřádek', null, null);
  const { rows } = await run(A, 'select * from public.gifts');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].letter, 'Druhý\nřádek');
  assert.equal(rows[0].opened_at, null);
  assert.equal(rows[0].from_name, null);
});

test('dárek: cizí nejde číst, změnit ani založit, anonym nemá nic', async () => {
  await save(A, 'Tajné');
  assert.equal((await run(B, 'select * from public.gifts')).rows.length, 0);
  assert.equal((await run(B, `update public.gifts set letter = 'x'`)).affectedRows, 0);
  await assert.rejects(run(B, `insert into public.gifts (user_id, letter) values ($1, 'x')`, [A]), /row-level security/);
  await assert.rejects(run(A, 'update public.gifts set user_id = $1', [B]), /permission denied/);
  await assert.rejects(run(null, 'select * from public.gifts'), /permission denied/);
  await assert.rejects(run(null, `insert into public.gifts (user_id, letter) values ($1, 'x')`, [A]), /permission denied/);
});

test('dárek: délky textů', async () => {
  await save(A, 'ž'.repeat(4000), 'x'.repeat(80));
  await assert.rejects(save(A, 'ž'.repeat(4001)), /check constraint/);
  await assert.rejects(save(A, ''), /check constraint/);
  await assert.rejects(save(A, 'x', 'x'.repeat(81)), /check constraint/);
});

test('dárek: skript jde spustit znovu a se smazaným účtem dárek zmizí', async () => {
  await save(B, 'Zůstane');
  await env.db.exec(readFileSync(new URL('../migrations/0009_gifts.sql', import.meta.url), 'utf8'));
  assert.equal((await run(B, 'select letter from public.gifts')).rows[0].letter, 'Zůstane');
  await env.db.query('delete from auth.users where id = $1', [B]);
  assert.equal((await env.db.query('select * from public.gifts where user_id = $1', [B])).rows.length, 0);
});
