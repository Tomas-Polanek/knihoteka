import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppleBooksClient } from '../src/applebooks.mjs';
import { createGoogleBooksClient } from '../src/google.mjs';
import { createKnihovnyClient } from '../src/knihovny.mjs';
import { createOpenLibraryClient } from '../src/openlibrary.mjs';

const clients = {
  apple: createAppleBooksClient,
  google: createGoogleBooksClient,
  knihovny: createKnihovnyClient,
  openLibrary: createOpenLibraryClient,
};

for (const [name, create] of Object.entries(clients)) {
  for (const status of [200, 404]) {
    if (name === 'apple' && status === 404) continue; // 404 u Apple je chyba a neukládá se
    test(`${name}: cache drží nejvýš 200 záznamů a zahazuje nejstarší (HTTP ${status})`, async () => {
      const client = create({
        apiKey: 'test',
        fetchImpl: async () => ({ ok: status === 200, status, json: async () => ({}) }),
        sleep: async () => {},
      });
      for (let i = 0; i < 250; i++) await client.search(`dotaz-${i}-`);
      const keys = [...client._cache.keys()];
      assert.equal(keys.length, 200);
      assert.ok(!keys.some((k) => k.includes('dotaz-0-')));
      assert.ok(keys.at(-1).includes('dotaz-249-'));
    });
  }
}
