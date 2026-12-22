import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './harness.mjs';

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const ADMIN = '00000000-0000-0000-0000-0000000000ad';
const { db, as } = await setup([A, B, ADMIN]);
await db.query(`update public.profiles set role = 'admin' where user_id = $1`, [ADMIN]);

const send = (uid, { jinak = null, upravit = null, rating = null, page = null }) =>
  as('authenticated', uid, () =>
    db.query(
      'insert into public.book_feedback (do_differently, change_request, rating, page) values ($1, $2, $3, $4)',
      [jinak, upravit, rating, page]
    )
  );
const count = async (uid) =>
  (await as('authenticated', uid, () => db.query('select id from public.book_feedback'))).rows.length;

test('zpětná vazba: přihlášený pošle vzkaz za sebe, nepřihlášený ne', async () => {
  await send(A, { jinak: 'Kalendář bych dal první.', rating: 4, page: 'calendar' });
  await send(B, { upravit: 'Větší obálky.' });
  const { rows } = await db.query('select user_id, rating, page from public.book_feedback order by id');
  assert.deepEqual(rows, [
    { user_id: A, rating: 4, page: 'calendar' },
    { user_id: B, rating: null, page: null },
  ]);
  await assert.rejects(
    as('anon', null, () => db.query(`insert into public.book_feedback (change_request) values ('x')`)),
    /permission denied/
  );
});

test('zpětná vazba: cizím jménem, prázdnou ani s hodnocením mimo 1–5 poslat nejde', async () => {
  await assert.rejects(
    as('authenticated', A, () =>
      db.query(`insert into public.book_feedback (user_id, change_request) values ($1, 'x')`, [B])
    ),
    /row-level security/
  );
  await assert.rejects(send(A, {}), /book_feedback_not_empty/);
  await assert.rejects(send(A, { upravit: 'x', rating: 6 }), /check constraint/);
});

test('zpětná vazba: každý vidí jen svou, správce všechny a upravit ji nejde', async () => {
  assert.equal(await count(A), 1);
  assert.equal(await count(B), 1);
  assert.equal(await count(ADMIN), 2);
  await assert.rejects(
    as('authenticated', A, () => db.query('update public.book_feedback set rating = 1')),
    /permission denied/
  );
});

test('zpětná vazba: opakované spuštění migrace vzkazy zachová', async () => {
  await db.exec(readFileSync(new URL('../migrations/0007_book_feedback.sql', import.meta.url), 'utf8'));
  assert.equal(await count(ADMIN), 2);
});

test('zpětná vazba: smaže ji autor nebo správce, nikdo jiný', async () => {
  const remove = (uid) =>
    as('authenticated', uid, () =>
      db.query('delete from public.book_feedback where user_id = $1 returning id', [A])
    );
  assert.equal((await remove(B)).rows.length, 0);
  assert.equal((await remove(ADMIN)).rows.length, 1);
});
