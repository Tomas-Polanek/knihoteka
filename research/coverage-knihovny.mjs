// Test pokrytí 18 českých titulů přes veřejné REST API Knihovny.cz (Centrální portál knihoven / NK ČR)
const UA = { 'User-Agent': 'knihoteka-probe/0.1 (https://github.com/Tomas-Polanek/knihoteka)' };
const titles = [
  ['Hana', 'Mornštajnová'], ['Listopád', 'Mornštajnová'], ['Prvok, Šampón, Tečka a Karel', 'Hartl'],
  ['Kafe a cigárko', 'Formanová'], ['Žítkovské bohyně', 'Tučková'], ['Vyhnání Gerty Schnirch', 'Tučková'],
  ['Jezero', 'Bianca Bellová'], ['Spalovač mrtvol', 'Fuks'], ['Krysař', 'Dyk'], ['Osudy dobrého vojáka Švejka', 'Hašek'],
  ['Petrolejové lampy', 'Havlíček'], ['Bylo nás pět', 'Poláček'], ['Válka s mloky', 'Čapek'], ['Hovory s TGM', 'Čapek'],
  ['Sestra', 'Topol'], ['Smrt krásných srnců', 'Pavel'], ['Muž, který se nevešel', 'Dvořáková'], ['Dědina', 'Skořepová'],
];

const fields = ['id', 'title', 'authors', 'formats', 'languages', 'isbns', 'publicationDates', 'publishers', 'physicalDescriptions', 'series', 'subjects', 'summary', 'cnb'];
const fParam = fields.map(f => 'field[]=' + encodeURIComponent(f)).join('&');

let found = 0, withIsbn = 0, withSubj = 0, withPages = 0, withSummary = 0, errors = 0;

async function checkOne([t, a]) {
  const q = encodeURIComponent(`${t} ${a}`);
  const url = `https://www.knihovny.cz/api/v1/search?lookfor=${q}&type=AllFields&filter[]=record_format_facet_mv:"0/BOOKS/"&filter[]=language:"Czech"&limit=5&${fParam}`;
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
    const j = await r.json();
    const recs = j.records || [];
    const best = recs.find(x => x.isbns?.length && x.summary?.length) || recs.find(x => x.isbns?.length) || recs[0];
    const ok = Boolean(best);
    if (ok) found++;
    if (best?.isbns?.length) withIsbn++;
    if (best?.subjects?.length) withSubj++;
    if (best?.physicalDescriptions?.length) withPages++;
    if (best?.summary?.length) withSummary++;
    return `${ok ? 'OK ' : '-- '} ${t} / ${a}: hits=${j.resultCount ?? 0} isbn=${best?.isbns?.[0] || '-'} subj=${best?.subjects?.length || 0} pages=${best?.physicalDescriptions?.[0] || '-'} sum=${Boolean(best?.summary?.length)}`;
  } catch (e) {
    errors++;
    return `ERR ${t} / ${a}: ${e.name || e.message}`;
  }
}

for (let i = 0; i < titles.length; i += 3) {
  const batch = await Promise.all(titles.slice(i, i + 3).map(checkOne));
  for (const line of batch) console.log(line);
}
console.log(`\nSOUHRN Knihovny.cz: ${titles.length} titulů | nalezeno ${found} | s ISBN ${withIsbn} | s žánry/subjects ${withSubj} | se stranami ${withPages} | s anotací ${withSummary} | chyby/timeouty ${errors}`);
