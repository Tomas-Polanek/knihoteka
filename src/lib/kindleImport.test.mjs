import test from 'node:test';
import assert from 'node:assert/strict';
import {
  markDuplicateImportItems,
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
  assert.match(res.items[0].note, /První zajímavý citát/);
  assert.match(res.items[0].note, /Druhý citát/);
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
