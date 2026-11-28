import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

const ALICE = '11111111-1111-1111-1111-111111111111';
const BOB   = '22222222-2222-2222-2222-222222222222';
const CHARLIE = '33333333-3333-3333-3333-333333333333';

test('profiles: běžný uživatel vidí jen svůj profil a může měnit jen places (ne role)', async () => {
  const { db, as } = await setup([ALICE, BOB]);

  const own = await as('authenticated', ALICE, () =>
    db.query('select user_id, username, role, places from public.profiles order by username')
  );
  assert.equal(own.rows.length, 1);
  assert.equal(own.rows[0].username, 'user1');
  assert.equal(own.rows[0].role, 'user');

  // Může si uložit vlastní místa pro knihy (book_places)
  await as('authenticated', ALICE, () =>
    db.query("update public.profiles set book_places = array['Kindle', 'Knihovna'] where user_id = $1", [ALICE])
  );
  const updated = await as('authenticated', ALICE, () =>
    db.query('select book_places from public.profiles where user_id = $1', [ALICE])
  );
  assert.deepEqual(updated.rows[0].book_places, ['Kindle', 'Knihovna']);

  // Nesmí povýšit svou roli na admin
  await assert.rejects(
    as('authenticated', ALICE, () =>
      db.query("update public.profiles set role = 'admin' where user_id = $1", [ALICE])
    ),
    /permission denied/
  );
});

test('profiles: admin vidí všechny profily, ale stále nevidí cizí knihy', async () => {
  const { db, as } = await setup([ALICE, BOB]);
  await db.query("update public.profiles set role = 'admin' where user_id = $1", [ALICE]);

  const allProfiles = await as('authenticated', ALICE, () =>
    db.query('select username, role from public.profiles order by username')
  );
  assert.equal(allProfiles.rows.length, 2);

  await as('authenticated', BOB, () =>
    db.query("insert into public.books (title, source, genres, cnb) values ('Listopád', 'knihovny', array['české romány'], 'cnb003331234')")
  );

  const aliceBooks = await as('authenticated', ALICE, () =>
    db.query('select title from public.books')
  );
  assert.equal(aliceBooks.rows.length, 0);
});

test('profiles: signup trigger vytvoří profil z metadata a odmítne neplatné jméno', async () => {
  const { db } = await setup([ALICE]);

  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, 'karel@users.knihoteka.app', '{\"username\": \"karel.novak\"}'::jsonb)",
    [CHARLIE]
  );
  const { rows } = await db.query('select username, role from public.profiles where user_id = $1', [CHARLIE]);
  assert.equal(rows[0].username, 'karel.novak');
  assert.equal(rows[0].role, 'user');

  await assert.rejects(
    db.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ('44444444-4444-4444-4444-444444444444', 'x@users.knihoteka.app', '{\"username\": \"ab\"}'::jsonb)"
    ),
    /Neplatné uživatelské jméno/
  );
});
