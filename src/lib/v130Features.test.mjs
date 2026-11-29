import test from 'node:test';
import assert from 'node:assert/strict';
import { computeExtendedYearStats } from './timelineStats.mjs';
import { extractAllTags, filterAndSortLibraryBooks } from './libraryLogic.mjs';

test('computeExtendedYearStats spočítá měsíce, top autory, žánry, nejdelší/nejkratší knihu i strany/den', () => {
  const items = [
    {
      book: { id: 1, title: 'Listopád', authors: ['Alena Mornštajnová'], genres: ['České romány'], pages: 300 },
      reading: { id: 1, status: 'finished', started_on: '2026-11-01', finished_on: '2026-11-10', date_precision: 'day' },
    },
    {
      book: { id: 2, title: 'Hana', authors: ['Alena Mornštajnová'], genres: ['České romány', 'Historie'], pages: 200 },
      reading: { id: 2, status: 'finished', started_on: '2026-10-01', finished_on: '2026-10-10', date_precision: 'day' },
    },
    {
      book: { id: 3, title: 'Duna', authors: ['Frank Herbert'], genres: ['Sci-fi'], pages: 600 },
      reading: { id: 3, status: 'finished', started_on: null, finished_on: '2026-11-20', date_precision: 'day' },
    },
  ];

  const ext = computeExtendedYearStats(items, 2026);
  assert.equal(ext.monthlyCounts[9], 1); // říjen
  assert.equal(ext.monthlyCounts[10], 2); // listopad
  assert.equal(ext.topAuthors[0].name, 'Alena Mornštajnová');
  assert.equal(ext.topAuthors[0].count, 2);
  assert.equal(ext.topGenres[0].name, 'České romány');
  assert.equal(ext.longestBook.title, 'Duna');
  assert.equal(ext.shortestBook.title, 'Hana');
  assert.equal(ext.avgPagesPerDay, 25); // (300 + 200) / (10 + 10) = 25 stran/den
});

test('extractAllTags a filterAndSortLibraryBooks filtrují knihy podle vlastních štítků', () => {
  const books = [
    { id: 1, title: 'Listopád', tags: ['Oblíbené', 'Klasika'], want_to_read: false, created_at: '2026-11-01' },
    { id: 2, title: 'Duna', tags: ['Oblíbené', 'Sci-fi polička'], want_to_read: false, created_at: '2026-11-02' },
    { id: 3, title: 'Saturnin', tags: [], want_to_read: false, created_at: '2026-11-03' },
  ];
  const tags = extractAllTags(books);
  assert.equal(tags[0].tag, 'Oblíbené');
  assert.equal(tags[0].count, 2);

  const filtered = filterAndSortLibraryBooks(books, {
    mode: 'library',
    filter: 'all',
    search: '',
    sort: 'newest',
    tag: 'Klasika',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].title, 'Listopád');
});
