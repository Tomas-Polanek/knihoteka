#!/usr/bin/env node
// Uloží skutečné odpovědi Open Library jako fixtures pro offline testy (npm run fixtures, vyžaduje síť).
import { writeFileSync, mkdirSync } from 'node:fs';
import { DEFAULT_UA, OL_BASE } from '../src/openlibrary.mjs';

const dir = new URL('../test/fixtures/', import.meta.url);
mkdirSync(dir, { recursive: true });
const paths = {
  'books-9788024606835.json': '/api/books?bibkeys=ISBN:9788024606835&format=json&jscmd=data',
  'isbn-9788024606835.json': '/isbn/9788024606835.json',
  'books-9780000000002.json': '/api/books?bibkeys=ISBN:9780000000002&format=json&jscmd=data',
  'isbn-9780000000002.json': '/isbn/9780000000002.json',
  'books-9788000000008.json': '/api/books?bibkeys=ISBN:9788000000008&format=json&jscmd=data',
  'search-valka-s-mloky.json': '/search.json?q=V%C3%A1lka%20s%20mloky%20%C4%8Capek&fields=key,title,author_name,first_publish_year,cover_i,edition_count,language,isbn&limit=5',
};
for (const [file, path] of Object.entries(paths)) {
  const res = await fetch(OL_BASE + path, { headers: { 'User-Agent': DEFAULT_UA } });
  const body = await res.text();
  writeFileSync(new URL(file, dir), JSON.stringify({ recordedAt: new Date().toISOString(), path, status: res.status, body: JSON.parse(body) }, null, 2));
  console.log(`${res.status} ${path} -> ${file}`);
  await new Promise((r) => setTimeout(r, 500));
}
