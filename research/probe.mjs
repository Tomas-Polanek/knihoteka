// Probe knižních API – živé ověření dostupnosti a formátu odpovědí
const UA = { 'User-Agent': 'knihoteka-probe/0.1 (https://github.com/Tomas-Polanek/knihoteka)' };
async function get(url, opts = {}) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { ...UA, ...(opts.headers || {}) }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const text = await r.text();
    const hdr = {};
    for (const k of ['content-type', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'retry-after', 'cache-control', 'access-control-allow-origin']) if (r.headers.get(k)) hdr[k] = r.headers.get(k);
    return { url, status: r.status, ms: Date.now() - t0, hdr, body: text };
  } catch (e) { return { url, error: String(e), ms: Date.now() - t0 }; }
}
function show(label, res, n = 900) {
  console.log(`\n===== ${label}\n${res.url}\nstatus=${res.status ?? 'ERR'} ms=${res.ms} hdr=${JSON.stringify(res.hdr || {})} ${res.error || ''}`);
  if (res.body) console.log(res.body.slice(0, n).replace(/\s+/g, ' '));
}
const q = process.argv[2] || 'all';
if (q === 'all' || q === 'search') {
  show('GB search Saturnin', await get('https://www.googleapis.com/books/v1/volumes?q=intitle:Saturnin+inauthor:Jirotka&langRestrict=cs&maxResults=5'), 2500);
  show('OL search Saturnin', await get('https://openlibrary.org/search.json?q=Saturnin+Jirotka&fields=key,title,author_name,isbn,language,edition_count,cover_i,first_publish_year&limit=5'), 2500);
  show('OL search Babička Němcová', await get('https://openlibrary.org/search.json?title=Babi%C4%8Dka&author=N%C4%9Bmcov%C3%A1&fields=key,title,author_name,isbn,language,edition_count,cover_i&limit=3'), 1500);
}
if (q === 'all' || q === 'isbn') {
  const isbn = process.argv[3] || '9788025701046';
  show('OL isbn', await get(`https://openlibrary.org/isbn/${isbn}.json`), 1500);
  show('OL books api', await get(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`), 1500);
  show('GB isbn', await get(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`), 2000);
  show('ObalkyKnih books', await get(`https://cache.obalkyknih.cz/api/books?multi=${encodeURIComponent(JSON.stringify([{ isbn }]))}`), 2000);
  show('NKC X-server find', await get(`https://aleph.nkp.cz/X?op=find&base=nkc&request=sbn=${isbn}`), 1200);
  show('OL cover', await get(`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`), 100);
}
if (q === 'all' || q === 'terms') {
  for (const [l, u] of [
    ['OL API docs', 'https://openlibrary.org/developers/api'],
    ['OL covers docs', 'https://openlibrary.org/dev/docs/api/covers'],
    ['GB terms', 'https://developers.google.com/books/terms'],
    ['ObalkyKnih API', 'https://www.obalkyknih.cz/doc/ObalkyKnih-API.pdf'],
    ['ObalkyKnih podmínky', 'https://www.obalkyknih.cz/podminky-uziti'],
    ['NKC X-server', 'https://aleph.nkp.cz/X?op=find&base=nkc&request=wrd=saturnin'],
    ['DatabazeKnih robots', 'https://www.databazeknih.cz/robots.txt'],
  ]) { const r = await get(u); show(l, { ...r, body: r.body && r.body.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ') }, 1500); }
}
