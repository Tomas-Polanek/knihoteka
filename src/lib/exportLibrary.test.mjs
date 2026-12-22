import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsvExport, buildJsonBackup } from './exportLibrary.mjs';

test('buildJsonBackup vytvoří validní strukturovanou zálohu knih i čtení', () => {
  const json = buildJsonBackup({
    username: 'bohumil',
    exportedAt: '2026-11-29T00:00:00Z',
    books: [{ id: 1, title: 'Listopád', authors: ['Alena Mornštajnová'], tags: ['Oblíbené'] }],
    readings: [{ id: 10, book_id: 1, status: 'finished', finished_on: '2026-11-22', rating: 10 }],
  });
  const parsed = JSON.parse(json);
  assert.equal(parsed.app, 'knihoteka');
  assert.equal(parsed.username, 'bohumil');
  assert.equal(parsed.counts.books, 1);
  assert.equal(parsed.counts.readings, 1);
  assert.deepEqual(parsed.books[0].tags, ['Oblíbené']);
});

test('buildCsvExport přidá UTF-8 BOM, správně escapuje uvozovky/čárky a spočítá agregace', () => {
  const csv = buildCsvExport({
    books: [
      {
        id: 1,
        title: 'Prvok, Šampón, Tečka a Karel',
        authors: ['Patrik Hartl'],
        isbn13: '9788076112902',
        publish_year: 2012,
        pages: 222,
        format: 'ebook',
        genres: ['Humor'],
        tags: ['Na dovolenou', 'Oblíbené'],
        want_to_read: false,
        note: 'Skvělá "oddechovka",\ndoporučuji.',
      },
    ],
    readings: [
      { id: 1, book_id: 1, status: 'finished', finished_on: '2026-10-05', rating: 9, place: 'Kindle' },
      { id: 2, book_id: 1, status: 'finished', finished_on: '2026-11-10', rating: 10, place: 'Kindle' },
    ],
  });

  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /"Prvok, Šampón, Tečka a Karel"/);
  assert.match(csv, /Na dovolenou; Oblíbené/);
  assert.match(csv, /Dočteno,Ne,2,2026-11-10,"9,5",Kindle/);
  assert.match(csv, /"Skvělá ""oddechovka"",\ndoporučuji\."/);
});

test('buildCsvExport zneškodní vzorce v textech, čísla nechá čísly a JSON nemění', () => {
  const books = ['=1+1', '+420', '-Pomlčka', '@SUM(A1)', '\ttab', '\rcr', '=HYPERLINK("http://x";"y")'].map(
    (title, i) => ({ id: i, title, authors: ['=A'], series_index: -1.5, note: 'a = b' })
  );
  const lines = buildCsvExport({ books }).slice(1).split('\r\n');
  assert.ok(lines[1].startsWith("'=1+1,'=A,"));
  assert.ok(lines[2].startsWith("'+420,"));
  assert.ok(lines[3].startsWith("'-Pomlčka,"));
  assert.ok(lines[4].startsWith("'@SUM(A1),"));
  assert.ok(lines[5].startsWith("'\ttab,"));
  assert.ok(lines[6].startsWith(`"'\rcr",`));
  assert.ok(lines[7].startsWith(`"'=HYPERLINK(""http://x"";""y"")",`));
  assert.match(lines[1], /,-1\.5,/);
  assert.ok(lines[1].endsWith(',a = b'));
  assert.deepEqual(JSON.parse(buildJsonBackup({ books })).books, books);
});
