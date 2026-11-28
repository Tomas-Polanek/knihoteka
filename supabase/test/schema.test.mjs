import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';
import { mapReadingDbError } from '../../src/lib/readingLogic.mjs';

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const { db, as } = await setup([A, B]);

const addBook = (title, extra = {}) =>
  db.query(
    `insert into public.books (title, authors, isbn13, pages, source, ol_work_key)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [title, extra.authors ?? [], extra.isbn13 ?? null, extra.pages ?? null, extra.source ?? 'manual', extra.work ?? null],
  ).then((r) => r.rows[0].id);

const addReading = (bookId, f = {}) =>
  db.query(
    `insert into public.readings (book_id, status, started_on, finished_on, rating, progress_pages)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [bookId, f.status ?? 'reading', f.started ?? null, f.finished ?? null, f.rating ?? null, f.page ?? null],
  );

let saturnin, mloci, bBook;
before(async () => {
  await as('authenticated', A, async () => {
    saturnin = await addBook('Saturnin', { authors: ['Zdeněk Jirotka'], isbn13: '9788024606835', pages: 263, source: 'openlibrary', work: 'OL11117272W' });
    mloci = await addBook('Válka s mloky', { authors: ['Karel Čapek'], pages: 280 });
    await addReading(saturnin, { status: 'finished', started: '2019-01-02', finished: '2019-01-20', rating: 8 });
    await addReading(saturnin, { status: 'finished', started: '2024-06-01', finished: '2024-06-10', rating: 10 });
    await addReading(mloci, { status: 'reading', started: '2026-11-01', page: 120 });
  });
  await as('authenticated', B, async () => {
    bBook = await addBook('Krysař', { authors: ['Viktor Dyk'] });
  });
});

test('uživatel vidí jen své knihy, čtení i přehled knihovny', async () => {
  for (const [uid, n] of [[A, 2], [B, 1]]) {
    await as('authenticated', uid, async () => {
      for (const rel of ['books', 'library']) {
        const { rows } = await db.query(`select user_id from public.${rel}`);
        assert.equal(rows.length, n, `${rel} pro ${uid}`);
        assert.ok(rows.every((r) => r.user_id === uid));
      }
    });
  }
  await as('authenticated', B, async () => {
    assert.equal((await db.query('select 1 from public.readings')).rows.length, 0);
  });
});

test('anonym nevidí nic (RLS politiky platí jen pro authenticated)', async () => {
  await as('anon', null, async () => {
    for (const rel of ['books', 'readings']) {
      assert.equal((await db.query(`select * from public.${rel}`)).rows.length, 0, rel);
    }
  });
});

test('B nemůže připojit čtení ke knize uživatele A ani ji měnit/mazat', async () => {
  await as('authenticated', B, async () => {
    await assert.rejects(addReading(saturnin), /foreign key|row-level security/);
    assert.equal((await db.query(`update public.books set title = 'hacked' where id = $1`, [saturnin])).affectedRows, 0);
    assert.equal((await db.query(`delete from public.books where id = $1`, [saturnin])).affectedRows, 0);
    await assert.rejects(
      db.query(`insert into public.books (user_id, title) values ($1, 'Podvrh')`, [A]),
      /row-level security/,
    );
  });
  const { rows } = await db.query(`select title from public.books where id = $1`, [saturnin]);
  assert.equal(rows[0].title, 'Saturnin');
});

test('přehled knihovny agreguje opakovaná čtení a rozečtenou knihu', async () => {
  const { rows } = await as('authenticated', A, () => db.query('select * from public.library order by title'));
  const s = rows.find((r) => r.title === 'Saturnin');
  assert.equal(Number(s.finished_count), 2);
  assert.equal(Number(s.avg_rating), 9);
  assert.equal(s.last_finished.toISOString().slice(0, 10), '2024-06-10');
  assert.equal(s.is_reading, false);
  const m = rows.find((r) => r.title === 'Válka s mloky');
  assert.equal(m.is_reading, true);
  assert.equal(m.current_page, 120);
  assert.equal(Number(m.finished_count), 0);
});

test('integritní pravidla: ISBN, data, stav, duplicita, jedno rozečtení', async () => {
  await as('authenticated', A, async () => {
    await assert.rejects(addBook('Špatné ISBN', { isbn13: '12345' }), /check/);
    await assert.rejects(addBook('Duplicitní Saturnin', { isbn13: '9788024606835' }), /unique|duplicate/);
    await assert.rejects(addReading(mloci, { status: 'finished', started: '2026-01-10', finished: '2026-01-01' }), /check/);
    await assert.rejects(addReading(mloci, { status: 'finished' }), /check/); // dočteno bez data
    await assert.rejects(addReading(mloci, { status: 'reading' }), /unique|duplicate/); // druhé rozečtení
    await assert.rejects(addReading(mloci, { rating: 11, status: 'abandoned' }), /check/);
  });
  // stejné ISBN u jiného uživatele je v pořádku
  await as('authenticated', B, () => addBook('Saturnin', { isbn13: '9788024606835' }));
});

test('smazání knihy smaže i její čtení', async () => {
  await as('authenticated', B, async () => {
    await addReading(bBook, { status: 'abandoned' });
    await db.query('delete from public.books where id = $1', [bBook]);
    assert.equal((await db.query('select 1 from public.readings where book_id = $1', [bBook])).rows.length, 0);
  });
});

test('životní cyklus čtení: reading -> finished -> nové reading -> abandoned -> nové reading', async () => {
  await as('authenticated', A, async () => {
    const lifecycleBook = await addBook('Hobit', { authors: ['J. R. R. Tolkien'], pages: 310 });

    // 1. Založení aktivního čtení s průběhem
    const { rows: r1Rows } = await db.query(
      `insert into public.readings (book_id, status, started_on, progress_pages, progress_pct, place)
       values ($1, 'reading', '2026-01-05', 155, 50, 'Domácí knihovna') returning id`,
      [lifecycleBook],
    );
    const r1Id = r1Rows[0].id;

    // 2. Dokončení na finished s date_precision = 'month' a hodnocením -> uvolní aktivní slot
    await db.query(
      `update public.readings
       set status = 'finished', finished_on = '2026-01-05', date_precision = 'month',
           progress_pages = 310, progress_pct = 100, rating = 9
       where id = $1`,
      [r1Id],
    );

    // 3. Nové aktivní čtení stejné knihy nyní projde
    const { rows: r2Rows } = await db.query(
      `insert into public.readings (book_id, status, started_on, progress_pages, progress_pct)
       values ($1, 'reading', '2026-06-01', 40, 13) returning id`,
      [lifecycleBook],
    );
    const r2Id = r2Rows[0].id;

    // 4. Odložení na abandoned rovněž uvolní aktivní slot pro další čtení
    await db.query(
      `update public.readings set status = 'abandoned', finished_on = null where id = $1`,
      [r2Id],
    );

    const { rows: r3Rows } = await db.query(
      `insert into public.readings (book_id, status, started_on, progress_pages, progress_pct)
       values ($1, 'reading', '2026-10-01', 10, 3) returning id`,
      [lifecycleBook],
    );
    const r3Id = r3Rows[0].id;

    // 5. Kontrola mezí progress_pages, progress_pct a date_precision
    await assert.rejects(
      db.query(`update public.readings set progress_pages = -1 where id = $1`, [r3Id]),
      /check/,
    );
    await assert.rejects(
      db.query(`update public.readings set progress_pct = 101 where id = $1`, [r3Id]),
      /check/,
    );
    await assert.rejects(
      db.query(`update public.readings set progress_pct = -1 where id = $1`, [r3Id]),
      /check/,
    );
    await assert.rejects(
      db.query(`update public.readings set date_precision = 'week' where id = $1`, [r1Id]),
      /check/,
    );

    // 6. Smazání jednoho čtení zachová knihu a přepočítá pohled library
    await db.query(`delete from public.readings where id = $1`, [r3Id]);
    const { rows: libRows } = await db.query(
      `select finished_count, is_reading, current_page from public.library where book_id = $1`,
      [lifecycleBook],
    );
    assert.equal(libRows.length, 1);
    assert.equal(Number(libRows[0].finished_count), 1);
    assert.equal(libRows[0].is_reading, false);
    assert.equal(libRows[0].current_page, null);
  });
});

test('RLS izolace UPDATE a DELETE na readings pro cizího uživatele', async () => {
  const { rows } = await as('authenticated', A, () =>
    db.query(`select id, rating from public.readings where book_id = $1 limit 1`, [saturnin]),
  );
  const targetId = rows[0].id;

  await as('authenticated', B, async () => {
    const upd = await db.query(`update public.readings set rating = 1 where id = $1`, [targetId]);
    assert.equal(upd.affectedRows, 0);
    const del = await db.query(`delete from public.readings where id = $1`, [targetId]);
    assert.equal(del.affectedRows, 0);
  });

  const { rows: afterRows } = await as('authenticated', A, () =>
    db.query(`select rating from public.readings where id = $1`, [targetId]),
  );
  assert.equal(afterRows.length, 1);
  assert.equal(afterRows[0].rating, rows[0].rating);
});

test('mapReadingDbError správně mapuje skutečné PGlite chyby z tabulky readings', async () => {
  await as('authenticated', A, async () => {
    await assert.rejects(
      async () => {
        try {
          await addReading(mloci, { status: 'finished', started: '2026-02-10', finished: '2026-02-01' });
        } catch (err) {
          assert.match(mapReadingDbError(err), /začátku čtení/i);
          throw err;
        }
      },
      /readings_check/,
    );

    await assert.rejects(
      async () => {
        try {
          await addReading(mloci, { status: 'finished' });
        } catch (err) {
          assert.match(mapReadingDbError(err), /datum dočtení/i);
          throw err;
        }
      },
      /readings_check1/,
    );

    await assert.rejects(
      async () => {
        try {
          await addReading(mloci, { status: 'reading' });
        } catch (err) {
          assert.match(mapReadingDbError(err), /rozečtenou/i);
          throw err;
        }
      },
      /readings_one_active_uq/,
    );

    await assert.rejects(
      async () => {
        try {
          await addReading(mloci, { status: 'abandoned', rating: 11 });
        } catch (err) {
          assert.match(mapReadingDbError(err), /povoleném rozsahu/i);
          throw err;
        }
      },
      /readings_rating_check/,
    );
  });
});
