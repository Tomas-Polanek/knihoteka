import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './harness.mjs';

const A = '00000000-0000-0000-0000-00000000000a';
const { db, as } = await setup([A]);

test('health: anon funkci zavolá, k profilům se ale dál nedostane', async () => {
  await as('anon', null, async () => {
    assert.deepEqual((await db.query('select public.health() as ok')).rows, [{ ok: true }]);
    await assert.rejects(db.query('select user_id from public.profiles'), /permission denied/);
  });
});

test('health: opravdu čte tabulku a prázdná tabulka není porucha', async () => {
  await db.exec('begin');
  await db.exec('delete from public.profiles');
  assert.equal((await db.query('select public.health() as ok')).rows[0].ok, true);
  await db.exec('rollback; begin; alter table public.profiles rename to profiles_x');
  await assert.rejects(db.query('select public.health()'), /profiles/);
  await db.exec('rollback');
});

test('health: přihlášený uživatel právo nemá a migrace jde spustit znovu', async () => {
  await db.exec(readFileSync(new URL('../migrations/0005_health.sql', import.meta.url), 'utf8'));
  await as('authenticated', A, () =>
    assert.rejects(db.query('select public.health()'), /permission denied/)
  );
});
