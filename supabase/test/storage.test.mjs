import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './harness.mjs';

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const { db, as } = await setup([A, B]);

before(async () => {
  await db.query(
    "insert into storage.buckets (id, name, public) values ('other', 'other', false) on conflict (id) do nothing",
  );
});

test('storage: bucket covers má správnou konfiguraci', async () => {
  const { rows } = await db.query(
    "select id, name, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'covers'",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'covers');
  assert.equal(rows[0].public, true);
  assert.equal(Number(rows[0].file_size_limit), 2097152);
  assert.deepEqual(rows[0].allowed_mime_types, ['image/webp', 'image/jpeg', 'image/png']);
});

test('storage: migrace 0003_storage_covers.sql je idempotentní a vytvoří 4 RLS politiky', async () => {
  const migrationSql = readFileSync(
    new URL('../migrations/0003_storage_covers.sql', import.meta.url),
    'utf8',
  );
  await db.exec(migrationSql);

  const { rows } = await db.query(`
    select policyname, cmd
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname like 'covers\\_%' escape '\\'
    order by policyname
  `);
  assert.deepEqual(
    rows.map((r) => [r.policyname, r.cmd]),
    [
      ['covers_delete_own', 'DELETE'],
      ['covers_insert_own', 'INSERT'],
      ['covers_select_own', 'SELECT'],
      ['covers_update_own', 'UPDATE'],
    ],
  );
});

test('storage: vlastník A může vytvářet, číst, upravovat a mazat své obálky', async () => {
  await as('authenticated', A, async () => {
    await db.query(
      `insert into storage.objects (bucket_id, name, metadata)
       values ('covers', $1, '{"mimetype":"image/webp"}'::jsonb),
              ('covers', $2, '{"mimetype":"image/jpeg"}'::jsonb)`,
      [`${A}/book1.webp`, `${A}/nested/book2.jpg`],
    );

    const selected = await db.query(
      `select name, metadata from storage.objects where bucket_id = 'covers' order by name`,
    );
    assert.equal(selected.rows.length, 2);
    assert.deepEqual(
      selected.rows.map((r) => r.name),
      [`${A}/book1.webp`, `${A}/nested/book2.jpg`],
    );

    const upd = await db.query(
      `update storage.objects
       set name = $1, metadata = '{"mimetype":"image/webp","size":12345}'::jsonb
       where bucket_id = 'covers' and name = $2`,
      [`${A}/book1-renamed.webp`, `${A}/book1.webp`],
    );
    assert.equal(upd.affectedRows, 1);

    const del = await db.query(
      `delete from storage.objects where bucket_id = 'covers' and name = $1`,
      [`${A}/nested/book2.jpg`],
    );
    assert.equal(del.affectedRows, 1);

    const remaining = await db.query(
      `select name from storage.objects where bucket_id = 'covers'`,
    );
    assert.deepEqual(
      remaining.rows.map((r) => r.name),
      [`${A}/book1-renamed.webp`],
    );
  });
});

test('storage: izolace mezi uživateli A a B včetně zákazu přesunu přes UPDATE', async () => {
  const targetName = `${A}/isolated.webp`;
  await as('authenticated', A, async () => {
    await db.query(
      `insert into storage.objects (bucket_id, name, metadata)
       values ('covers', $1, '{"mimetype":"image/webp"}'::jsonb)`,
      [targetName],
    );
  });

  await as('authenticated', B, async () => {
    const visibleToB = await db.query(
      `select name from storage.objects where bucket_id = 'covers' and name = $1`,
      [targetName],
    );
    assert.equal(visibleToB.rows.length, 0);

    await assert.rejects(
      db.query(
        `insert into storage.objects (bucket_id, name) values ('covers', $1)`,
        [`${A}/hack.webp`],
      ),
      /row-level security/,
    );

    const updB = await db.query(
      `update storage.objects set metadata = '{"hacked":true}'::jsonb where bucket_id = 'covers' and name = $1`,
      [targetName],
    );
    assert.equal(updB.affectedRows, 0);

    const delB = await db.query(
      `delete from storage.objects where bucket_id = 'covers' and name = $1`,
      [targetName],
    );
    assert.equal(delB.affectedRows, 0);
  });

  // A nemůže svůj objekt přesunout do složky uživatele B ani do jiného bucketu
  await as('authenticated', A, async () => {
    await assert.rejects(
      db.query(
        `update storage.objects set name = $1 where bucket_id = 'covers' and name = $2`,
        [`${B}/stolen.webp`, targetName],
      ),
      /row-level security/,
    );

    await assert.rejects(
      db.query(
        `update storage.objects set bucket_id = 'other' where bucket_id = 'covers' and name = $1`,
        [targetName],
      ),
      /row-level security/,
    );
  });

  const { rows } = await db.query(
    `select name, metadata from storage.objects where bucket_id = 'covers' and name = $1`,
    [targetName],
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].metadata, { mimetype: 'image/webp' });
});

test('storage: odmítne kořenovou cestu, prázdné jméno a úvodní lomítko', async () => {
  await as('authenticated', A, async () => {
    for (const invalidName of ['root.webp', '', `/${A}/x.webp`, null]) {
      await assert.rejects(
        db.query(
          `insert into storage.objects (bucket_id, name) values ('covers', $1)`,
          [invalidName],
        ),
        /row-level security/,
      );
    }
  });
});

test('storage: role anon je na storage.objects blokována a zápis do storage.buckets je zakázán', async () => {
  await as('anon', null, async () => {
    const sel = await db.query(`select * from storage.objects`);
    assert.equal(sel.rows.length, 0);

    await assert.rejects(
      db.query(`insert into storage.objects (bucket_id, name) values ('covers', $1)`, [`${A}/anon.webp`]),
      /row-level security/,
    );

    const upd = await db.query(`update storage.objects set name = 'x/y.webp'`);
    assert.equal(upd.affectedRows, 0);

    const del = await db.query(`delete from storage.objects`);
    assert.equal(del.affectedRows, 0);

    await assert.rejects(
      db.query(`insert into storage.buckets (id, name) values ('evil', 'evil')`),
      /permission denied/,
    );
  });

  await as('authenticated', A, async () => {
    await assert.rejects(
      db.query(`insert into storage.buckets (id, name) values ('evil', 'evil')`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`update storage.buckets set public = false where id = 'covers'`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`delete from storage.buckets where id = 'covers'`),
      /permission denied/,
    );
  });
});
