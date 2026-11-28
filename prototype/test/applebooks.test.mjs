import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppleBooksError,
  createAppleBooksClient,
  normalizeAppleBook,
} from '../src/applebooks.mjs';

test('normalizeAppleBook povýší artworkUrl100 na 600x900bb, vyčistí HTML popis a obecné žánry', () => {
  const rec = normalizeAppleBook({
    trackId: 1559173255,
    trackName: 'Listopád',
    artistName: 'Alena Mornštajnová',
    artworkUrl100: 'http://is1-ssl.mzstatic.com/image/thumb/Publication114/v4/05/f9/65/obalka.png/100x100bb.jpg',
    releaseDate: '2021-04-22T07:00:00Z',
    genres: ['Beletrie', 'Books', 'Knihy', 'Historické romány'],
    description: '<p>Děj románu začíná v <i>listopadu</i> 1989.<br/>Druhý odstavec &amp; pokračování.</p>',
    trackViewUrl: 'https://books.apple.com/cz/book/listopad/id1559173255',
  });

  assert.equal(rec.source, 'apple');
  assert.equal(rec.title, 'Listopád');
  assert.deepEqual(rec.authors, ['Alena Mornštajnová']);
  assert.equal(rec.publishYear, 2021);
  assert.deepEqual(rec.subjects, ['Beletrie', 'Historické romány']);
  assert.equal(
    rec.coverUrl,
    'https://is1-ssl.mzstatic.com/image/thumb/Publication114/v4/05/f9/65/obalka.png/600x900bb.jpg',
  );
  assert.equal(rec.description, 'Děj románu začíná v listopadu 1989.\nDruhý odstavec & pokračování.');
});

test('createAppleBooksClient search, lookupIsbn, cache a HTTP chyba', async () => {
  let calls = 0;
  const client = createAppleBooksClient({
    sleep: async () => {},
    fetchImpl: async (url) => {
      calls++;
      if (url.includes('fail')) {
        return { ok: false, status: 503, json: async () => ({}) };
      }
      if (url.includes('/lookup')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            resultCount: 1,
            results: [
              {
                trackId: 1,
                trackName: 'Hana',
                artistName: 'Alena Mornštajnová',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg',
              },
            ],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          resultCount: 1,
          results: [
            {
              trackId: 2,
              trackName: 'Animal Farm',
              artistName: 'George Orwell',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/y/100x100bb.jpg',
            },
          ],
        }),
      };
    },
  });

  const found = await client.search('Animal Farm Orwell', { limit: 2 });
  assert.equal(found.length, 1);
  assert.equal(found[0].coverUrl, 'https://is1-ssl.mzstatic.com/image/thumb/y/600x900bb.jpg');

  // Cache hit
  await client.search('Animal Farm Orwell', { limit: 2 });
  assert.equal(calls, 1);

  const byIsbn = await client.lookupIsbn('9788075774248');
  assert.equal(byIsbn.isbn13, '9788075774248');
  assert.equal(byIsbn.title, 'Hana');

  await assert.rejects(() => client.search('fail'), (e) => e instanceof AppleBooksError && e.status === 503);
});
