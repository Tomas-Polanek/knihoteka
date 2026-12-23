import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findMatchingCandidate,
  markDuplicateImportItems,
  parseDateToIso,
  parseKindleAuthors,
  parseImportText,
  validateImportFile,
} from './kindleImport.mjs';

test('validateImportFile akceptuje .csv/.txt do 10 MB a odmítne neplatné soubory', () => {
  assert.equal(validateImportFile({ name: 'goodreads.csv', size: 1024 }).ok, true);
  assert.equal(validateImportFile({ name: 'My Clippings.txt', size: 2048 }).ok, true);
  assert.equal(validateImportFile({ name: 'empty.csv', size: 0 }).ok, false);
  assert.equal(validateImportFile({ name: 'huge.csv', size: 11 * 1024 * 1024 }).ok, false);
  assert.equal(validateImportFile({ name: 'book.epub', size: 5000 }).ok, false);
});

test('parseImportText naparsuje Goodreads CSV včetně ISBN13, hodnocení 1-5 -> 1-10 a polic', () => {
  const csv = [
    'Book Id,Title,Author,ISBN,ISBN13,My Rating,Publisher,Number of Pages,Year Published,Original Publication Year,Date Read,Exclusive Shelf,My Review',
    '1,"Listopád",Alena Mornštajnová,="8027508116",="9788027508112",5,Host,292,2021,2021,2024/11/15,read,"Skvělá kniha, silný konec."',
    '2,"Animal Farm",George Orwell,"","",4,Penguin,112,2003,1945,,currently-reading,""',
    '3,"Hana",Alena Mornštajnová,"","",0,Host,312,2017,2017,,to-read,""',
  ].join('\n');

  const res = parseImportText(csv, 'goodreads_library_export.csv');
  assert.equal(res.format, 'goodreads-csv');
  assert.equal(res.items.length, 3);

  assert.equal(res.items[0].title, 'Listopád');
  assert.equal(res.items[0].isbn13, '9788027508112');
  assert.equal(res.items[0].rating, 10);
  assert.equal(res.items[0].status, 'finished');
  assert.equal(res.items[0].finishedOn, '2024-11-15');
  assert.equal(res.items[0].note, 'Skvělá kniha, silný konec.');

  assert.equal(res.items[1].status, 'reading');
  assert.equal(res.items[1].rating, 8);
  assert.equal(res.items[2].wantToRead, true);
  assert.equal(res.items[2].status, 'none');
});

test('parseImportText naparsuje Kindle My Clippings.txt a sloučí výpisky pro stejnou knihu', () => {
  const txt = [
    'Listopád (Alena Mornštajnová)',
    '- Your Highlight on page 12 | Location 180-185 | Added on Monday, November 10, 2024 8:00:00 PM',
    '',
    'První zajímavý citát z knihy.',
    '==========',
    'Listopád (Alena Mornštajnová)',
    '- Your Highlight on page 240 | Location 3100-3110 | Added on Friday, November 22, 2024 9:15:00 PM',
    '',
    'Druhý citát na konci.',
    '==========',
  ].join('\n');

  const res = parseImportText(txt, 'My Clippings.txt');
  assert.equal(res.format, 'kindle-clippings');
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].title, 'Listopád');
  assert.deepEqual(res.items[0].authors, ['Alena Mornštajnová']);
  assert.equal(res.items[0].startedOn, '2024-11-10');
  assert.equal(res.items[0].finishedOn, '2024-11-22');
  assert.equal(res.items[0].quotes.length, 2);
  assert.equal(res.items[0].note, null);
});

test('parseImportText naparsuje Amazon Kindle GDPR CSV a deduplikuje stejnou knihu', () => {
  const csv = [
    'ASIN,Product Name,Author,end_timestamp',
    'B001,Duna,Frank Herbert,2024-08-01T10:00:00Z',
    'B001,Duna,Frank Herbert,2024-08-19T21:00:00Z',
  ].join('\n');

  const res = parseImportText(csv, 'Kindle.Devices.ReadingSession.csv');
  assert.equal(res.format, 'amazon-kindle-csv');
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].title, 'Duna');
  assert.equal(res.items[0].startedOn, '2024-08-01');
  assert.equal(res.items[0].finishedOn, '2024-08-19');
});

test('markDuplicateImportItems rozpozná duplicity podle ISBN i názvu+autora bez diakritiky', () => {
  const parsed = [
    { id: '1', title: 'Listopad', authors: ['Alena Mornstajnova'], isbn13: null },
    { id: '2', title: 'Nová kniha', authors: ['Karel Čapek'], isbn13: '9788024606835' },
    { id: '3', title: 'Úplně nová', authors: ['Jan Novák'], isbn13: null },
  ];
  const existing = [
    { title: 'Listopád', authors: ['Alena Mornštajnová'], isbn13: null },
    { title: 'Saturnin', authors: ['Zdeněk Jirotka'], isbn13: '9788024606835' },
  ];
  const marked = markDuplicateImportItems(parsed, existing);
  assert.equal(marked[0].isDuplicate, true);
  assert.equal(marked[1].isDuplicate, true);
  assert.equal(marked[2].isDuplicate, false);
});

test('parseDateToIso čte česká, německá, anglická i americká data a odmítne neplatná', () => {
  const cases = {
    '5.11.2024': '2024-11-05',
    '25. 11. 2024': '2024-11-25',
    'pondělí 25. listopadu 2024 20:15:00': '2024-11-25',
    'Montag, 4. März 2024 20:15:00': '2024-03-04',
    'Added on Monday, November 25, 2024 12:15:00 AM': '2024-11-25',
    'Added on Monday, 25 November 2024 23:59:00': '2024-11-25',
    '11/25/2024': '2024-11-25',
    '2024/11/15': '2024-11-15',
    '2024-02-31': null,
    '31.2.2024': null,
    'Not Available': null,
    '': null,
  };
  for (const [raw, expected] of Object.entries(cases)) assert.equal(parseDateToIso(raw), expected, raw);
});

test('parseDateToIso převede čas s časovou zónou na místní den', () => {
  const original = process.env.TZ;
  process.env.TZ = 'Europe/Prague';
  try {
    assert.equal(parseDateToIso('2024-11-25T23:30:00Z'), '2024-11-26');
    assert.equal(parseDateToIso('2024-11-25 23:30:00 UTC'), '2024-11-26');
    assert.equal(parseDateToIso('2024-11-25T23:30:00+0100'), '2024-11-25');
    assert.equal(parseDateToIso('2024-11-25T10:00:00.000Z'), '2024-11-25');
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('parseKindleAuthors otočí příjmení a rozdělí více autorů', () => {
  assert.deepEqual(parseKindleAuthors('Čapek, Karel'), ['Karel Čapek']);
  assert.deepEqual(parseKindleAuthors('Tolkien, J. R. R.'), ['J. R. R. Tolkien']);
  assert.deepEqual(parseKindleAuthors('Čapek, Karel;Čapek, Josef'), ['Karel Čapek', 'Josef Čapek']);
  assert.deepEqual(parseKindleAuthors('Terry Pratchett, Neil Gaiman'), ['Terry Pratchett', 'Neil Gaiman']);
  assert.deepEqual(parseKindleAuthors('Kurt Vonnegut, Jr.'), ['Kurt Vonnegut Jr.']);
  assert.deepEqual(parseKindleAuthors('Karel Čapek'), ['Karel Čapek']);
  assert.deepEqual(parseKindleAuthors(''), []);
});

test('knihy z výpisků a z Amazonu nejsou samy o sobě dočtené', () => {
  const clip = parseImportText(
    'Duna (Herbert, Frank)\n- Your Highlight | Added on Monday, November 25, 2024 8:00:00 PM\n\nCitát.\n==========',
    'My Clippings.txt'
  ).items[0];
  assert.equal(clip.status, 'none');
  assert.equal(clip.statusKnown, false);

  const order = parseImportText('Product Name,Order Date\nDuna,2024-08-01', 'Kindle.csv').items[0];
  assert.equal(order.statusKnown, false);
  assert.equal(order.finishedOn, null, 'datum nákupu není datum dočtení');
});

test('Amazon CSV rozliší začátek a konec bez ohledu na pořadí sloupců', () => {
  const csv = 'start_timestamp,end_timestamp,Product Name\n2024-08-01T10:00:00Z,2024-08-03T10:00:00Z,Duna';
  const item = parseImportText(csv, 'Kindle.csv').items[0];
  assert.equal(item.startedOn, '2024-08-01');
  assert.equal(item.finishedOn, '2024-08-03');
});

test('Goodreads: rok tohoto vydání, vazba podle souboru a žádné vymyšlené místo', () => {
  const head = 'Title,Author,Binding,Year Published,Original Publication Year,Exclusive Shelf\n';
  const items = parseImportText(
    head + 'Animal Farm,George Orwell,Paperback,2003,1945,read\nDuna,Frank Herbert,Kindle Edition,,1965,read\nHana,A. M.,,,,read',
    'g.csv'
  ).items;
  assert.deepEqual(items.map((i) => i.publishYear), [2003, 1965, null]);
  assert.deepEqual(items.map((i) => i.format), ['print', 'ebook', null]);
  assert.ok(items.every((i) => i.place === null));
});

test('My Clippings: uloží se všechny výpisky, strana, pozice i druh', () => {
  const block = (i) => `Duna (Frank Herbert)\n- Your Highlight | Added on Monday, November 25, 2024\n\nCitát ${i}.\n==========\n`;
  const item = parseImportText([1, 2, 3, 4, 5, 6, 7].map(block).join(''), 'My Clippings.txt').items[0];
  assert.equal(item.quotes.length, 7);
  assert.equal(item.note, null);

  const clip = (meta, text) => `Duna (Frank Herbert)\n- ${meta}\n\n${text}\n==========\n`;
  const { quotes } = parseImportText(
    clip('Your Highlight on page 12 | Location 180-182 | Added on Monday, November 25, 2024', 'Strach zabíjí') +
      clip('Your Highlight on page 12 | Location 180-184 | Added on Monday, November 25, 2024', 'Strach zabíjí myšlení.') +
      clip('Your Note on page 12 | Location 184 | Added on Monday, November 25, 2024', 'Strach') +
      clip('Your Bookmark on page 30 | Location 400 | Added on Monday, November 25, 2024', '') +
      clip('Your Highlight on Location 900-901 | Added on Monday, November 25, 2024', 'Strach zabíjí') +
      clip('Ihre Notiz auf Seite 7 | Hinzugefügt am Montag, 25. November 2024', 'Merken'),
    'My Clippings.txt'
  ).items[0];
  assert.deepEqual(quotes, [
    { kind: 'quote', page: 12, location: 180, text: 'Strach zabíjí myšlení.' },
    { kind: 'note', page: 12, location: 184, text: 'Strach' },
    { kind: 'quote', page: null, location: 900, text: 'Strach zabíjí' },
    { kind: 'note', page: 7, location: null, text: 'Merken' },
  ]);
});

test('knihy v cyrilici nesplynou a „Čapek, Karel“ je tentýž autor jako „Karel Čapek“', () => {
  const block = (h) => `${h}\n- Your Highlight | Added on Monday, November 25, 2024\n\nX\n==========\n`;
  const { items } = parseImportText(block('Идиот (Достоевский)') + block('Мать (Горький)'), 'My Clippings.txt');
  assert.equal(items.length, 2);

  const [dup, other] = markDuplicateImportItems(
    [
      { id: '1', title: 'Krakatit', authors: ['Karel Čapek'], isbn13: null },
      { id: '2', title: 'Мать', authors: ['Горький'], isbn13: null },
    ],
    [
      { id: 5, title: 'Krakatit', authors: ['Čapek, Karel'], isbn13: null },
      { title: 'Идиот', authors: ['Достоевский'], isbn13: null },
    ]
  );
  assert.equal(dup.isDuplicate, true);
  assert.equal(dup.existingId, 5);
  assert.equal(other.isDuplicate, false);
});

test('findMatchingCandidate vezme jen stejnou knihu, ne první výsledek', () => {
  const c = (title, author, isbn13 = null) => ({ title, authors: author ? [author] : [], isbn13 });
  const list = [
    c('Duna: Mesiáš', 'Frank Herbert'),
    c('Duna', 'Jiný Autor'),
    c('Duna', ''),
    c('Duna', 'Herbert, Frank', '9788024606835'),
  ];
  const item = (o) => ({ title: 'Duna', authors: ['Frank Herbert'], isbn13: null, ...o });
  assert.equal(findMatchingCandidate(item(), list), list[3]);
  assert.equal(findMatchingCandidate(item({ title: 'Duna (Duna, #1)' }), list), list[3]);
  assert.equal(findMatchingCandidate(item({ title: 'Děti Duny' }), list), null);
  assert.equal(findMatchingCandidate(item({ authors: [] }), list), null, 'bez autora si nejsme jistí');
  assert.equal(findMatchingCandidate(item({ title: 'X', isbn13: '9788024606835' }), list), list[3]);
  assert.equal(findMatchingCandidate(item({ isbn13: '9788027508112' }), list), null);
});
