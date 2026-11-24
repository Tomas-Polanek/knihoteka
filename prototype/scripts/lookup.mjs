#!/usr/bin/env node
// Živé ověření proti Open Library (vyžaduje síť).
//   npm run lookup -- 9788024606835
//   npm run lookup -- "Válka s mloky Čapek"
import { createOpenLibraryClient } from '../src/openlibrary.mjs';
import { toIsbn13 } from '../src/isbn.mjs';

const arg = process.argv.slice(2).join(' ').trim();
if (!arg) {
  console.error('Použití: npm run lookup -- <ISBN | dotaz>');
  process.exit(2);
}
const ol = createOpenLibraryClient();
const t0 = Date.now();
if (toIsbn13(arg)) {
  const book = await ol.lookupIsbn(arg);
  if (!book) {
    console.log(`ISBN ${toIsbn13(arg)} nebylo v Open Library nalezeno → aplikace nabídne ruční zadání.`);
    process.exitCode = 1;
  } else console.log(JSON.stringify(book, null, 2));
} else {
  const results = await ol.search(arg, { limit: 5 });
  console.log(JSON.stringify(results, null, 2));
  if (!results.length) process.exitCode = 1;
}
console.error(`\n[${Date.now() - t0} ms, síťových požadavků: ${ol.stats.network}]`);
