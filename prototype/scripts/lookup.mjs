#!/usr/bin/env node
// Živé ověření proti zdrojům metadat (vyžaduje síť).
// Výchozí chování zachovává Open Library:
//   npm run lookup -- 9788024606835
//   npm run lookup -- "Válka s mloky Čapek"
// Volitelný přepínač zdroje:
//   npm run lookup -- --source=knihovny 9788074919404
//   npm run lookup -- --source=all 9788075770813
import { createOpenLibraryClient } from '../src/openlibrary.mjs';
import { createKnihovnyClient } from '../src/knihovny.mjs';
import { createGoogleBooksClient } from '../src/google.mjs';
import { lookupBookMetadata } from '../src/aggregate.mjs';
import { toIsbn13 } from '../src/isbn.mjs';

let source = 'openlibrary';
const terms = [];
for (const a of process.argv.slice(2)) {
  if (a.startsWith('--source=')) source = a.slice('--source='.length);
  else if (a === '--all') source = 'all';
  else terms.push(a);
}

const arg = terms.join(' ').trim();
if (!arg) {
  console.error('Použití: npm run lookup -- [--source=openlibrary|knihovny|google|all] <ISBN | dotaz>');
  process.exit(2);
}

const t0 = Date.now();
const ol = createOpenLibraryClient();
const kh = createKnihovnyClient();
const gbKey = process.env.GOOGLE_BOOKS_API_KEY;
const gb = gbKey ? createGoogleBooksClient({ apiKey: gbKey }) : null;

if (source === 'all') {
  const out = await lookupBookMetadata(arg, {
    knihovny: kh,
    google: gb ?? undefined,
    openLibrary: ol,
    limit: 5,
  });
  console.log(JSON.stringify(out, null, 2));
  if ((out.mode === 'isbn' && !out.book) || (out.mode === 'search' && !out.results.length)) {
    process.exitCode = 1;
  }
} else {
  const client = source === 'knihovny' ? kh : source === 'google' ? (gb ?? createGoogleBooksClient({ apiKey: gbKey })) : ol;
  if (toIsbn13(arg)) {
    const book = await client.lookupIsbn(arg);
    if (!book) {
      console.log(`ISBN ${toIsbn13(arg)} nebylo ve zdroji ${source} nalezeno → aplikace nabídne ruční zadání.`);
      process.exitCode = 1;
    } else console.log(JSON.stringify(book, null, 2));
  } else {
    const results = await client.search(arg, { limit: 5 });
    console.log(JSON.stringify(results, null, 2));
    if (!results.length) process.exitCode = 1;
  }
}

const net = ol.stats.network + kh.stats.network + (gb ? gb.stats.network : 0);
console.error(`\n[${Date.now() - t0} ms, síťových požadavků: ${net}]`);
