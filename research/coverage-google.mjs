// Test pokrytí 18 českých titulů přes Google Books API (vyžaduje GOOGLE_BOOKS_API_KEY v prostředí)
const KEY = process.env.GOOGLE_BOOKS_API_KEY;
if (!KEY) {
  console.error('Chybí proměnná prostředí GOOGLE_BOOKS_API_KEY.');
  process.exit(1);
}
const titles = [
  ['Hana', 'Mornštajnová'], ['Listopád', 'Mornštajnová'], ['Prvok, Šampón, Tečka a Karel', 'Hartl'],
  ['Kafe a cigárko', 'Formanová'], ['Žítkovské bohyně', 'Tučková'], ['Vyhnání Gerty Schnirch', 'Tučková'],
  ['Jezero', 'Bianca Bellová'], ['Spalovač mrtvol', 'Fuks'], ['Krysař', 'Dyk'], ['Osudy dobrého vojáka Švejka', 'Hašek'],
  ['Petrolejové lampy', 'Havlíček'], ['Bylo nás pět', 'Poláček'], ['Válka s mloky', 'Čapek'], ['Hovory s TGM', 'Čapek'],
  ['Sestra', 'Topol'], ['Smrt krásných srnců', 'Pavel'], ['Muž, který se nevešel', 'Dvořáková'], ['Dědina', 'Skořepová'],
];

let found = 0, withIsbn = 0, withCover = 0, withCat = 0, withDesc = 0, withPages = 0;
for (const [t, a] of titles) {
  const q = encodeURIComponent(`intitle:${t} inauthor:${a}`);
  const url = `https://www.googleapis.com/books/v1/volumes?q=${q}&langRestrict=cs&maxResults=5&key=${encodeURIComponent(KEY)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) {
    console.error(`HTTP ${r.status} pro ${t}: ${(await r.text()).slice(0, 300)}`);
    process.exit(1);
  }
  const j = await r.json();
  const items = (j.items || []).map(x => x.volumeInfo || {});
  const best = items.find(v => v.imageLinks && v.categories) || items.find(v => v.imageLinks) || items[0];
  const ok = Boolean(best);
  const isbn = best?.industryIdentifiers?.find(i => i.type === 'ISBN_13')?.identifier || best?.industryIdentifiers?.[0]?.identifier || '';
  if (ok) found++;
  if (isbn) withIsbn++;
  if (best?.imageLinks?.thumbnail) withCover++;
  if (best?.categories?.length) withCat++;
  if (best?.description) withDesc++;
  if (best?.pageCount) withPages++;
  console.log(`${ok ? 'OK ' : '-- '} ${t} / ${a}: hits=${items.length} isbn=${isbn || '-'} cover=${Boolean(best?.imageLinks?.thumbnail)} cat=${best?.categories?.[0] || '-'} pages=${best?.pageCount || '-'} desc=${Boolean(best?.description)}`);
  await new Promise(res => setTimeout(res, 200));
}
console.log(`\nSOUHRN Google Books: ${titles.length} titulů | nalezeno ${found} | s ISBN ${withIsbn} | s obálkou ${withCover} | s žánrem ${withCat} | se stranami ${withPages} | s anotací ${withDesc}`);
