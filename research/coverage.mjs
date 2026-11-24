// Orientační test pokrytí českých titulů v Open Library
const UA = { 'User-Agent': 'knihoteka-probe/0.1 (https://github.com/Tomas-Polanek/knihoteka)' };
const titles = [
  ['Hana', 'Mornštajnová'], ['Listopád', 'Mornštajnová'], ['Prvok, Šampón, Tečka a Karel', 'Hartl'],
  ['Kafe a cigárko', 'Formanová'], ['Žítkovské bohyně', 'Tučková'], ['Vyhnání Gerty Schnirch', 'Tučková'],
  ['Jezero', 'Bianca Bellová'], ['Spalovač mrtvol', 'Fuks'], ['Krysař', 'Dyk'], ['Osudy dobrého vojáka Švejka', 'Hašek'],
  ['Petrolejové lampy', 'Havlíček'], ['Bylo nás pět', 'Poláček'], ['Válka s mloky', 'Čapek'], ['Hovory s TGM', 'Čapek'],
  ['Sestra', 'Topol'], ['Smrt krásných srnců', 'Pavel'], ['Muž, který se nevešel', 'Dvořáková'], ['Dědina', 'Skořepová'],
];
let found = 0, withCze = 0, withCzeIsbn = 0, withCover = 0;
for (const [t, a] of titles) {
  const u = `https://openlibrary.org/search.json?title=${encodeURIComponent(t)}&author=${encodeURIComponent(a)}&fields=key,title,author_name,language,edition_count,cover_i,isbn&limit=5`;
  const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) });
  const j = await r.json();
  const docs = j.docs || [];
  const cze = docs.filter(d => (d.language || []).includes('cze'));
  const czeIsbn = cze.some(d => (d.isbn || []).some(i => /^(97[89])?80/.test(i)));
  if (docs.length) found++; if (cze.length) withCze++; if (czeIsbn) withCzeIsbn++; if (docs.some(d => d.cover_i)) withCover++;
  console.log(`${docs.length ? 'OK ' : '-- '} ${t} / ${a}: docs=${docs.length} cze=${cze.length} czIsbn=${czeIsbn} cover=${docs.some(d => d.cover_i)}`);
  await new Promise(r => setTimeout(r, 400));
}
console.log(`\nSOUHRN: ${titles.length} titulů | nalezeno ${found} | s českým vydáním ${withCze} | s ISBN 80-/978-80 ${withCzeIsbn} | s obálkou ${withCover}`);
