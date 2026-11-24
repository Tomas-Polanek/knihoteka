# Ověření zdrojů dat (živé testy 24. 11. 2026)

Všechny údaje níže byly ověřeny skutečnými HTTP požadavky z domácí sítě (veřejná IP, bez API klíčů)
skripty v [`research/`](../research) a [`prototype/scripts/`](../prototype/scripts). Kde se údaj opírá
jen o dokumentaci/vyhledávání a nebyl ověřen požadavkem, je to výslovně uvedeno.

## Souhrn

| Zdroj | Výsledek živého testu | Podmínky / limity | Role v Knihotéce |
|---|---|---|---|
| **Open Library** (openlibrary.org) | ✅ HTTP 200, bez klíče, JSON, CORS `*` na `/isbn` | Doporučený `User-Agent` s kontaktem; dle dokumentace ~1 req/s anonymně, ~3 req/s s identifikací; Covers API podle ISBN 100 req / 5 min / IP (podle ID bez limitu) *(dokumentace, neověřeno zátěží)*. Data CC0. | **Primární zdroj** (vyhledání, ISBN, obálky) |
| **Google Books API** | ❌ HTTP 429 `quota_limit_value: 0` bez klíče | Nutný vlastní API klíč z Google Cloud (výchozí kvóta dle dokumentace 1 000 dotazů/den *(neověřeno – klíč nemáme)*); ToS: zákaz zpoplatnění bez souhlasu Google, povinná atribuce | Volitelný doplněk po založení klíče |
| **ObalkyKnih.cz** (`cache.obalkyknih.cz/api/books`) | ❌ HTTP 404 „Unknown referer. You need to sign up … and provide your catalog URL“ | Služba pro **knihovny**: registrace, schválení, registrovaná URL katalogu (Referer), obálka musí odkazovat na obalkyknih.cz, zákaz hromadného ukládání obálek | Nejlepší pokrytí českých obálek, ale **jen po schválené registraci** – nepočítat s ní |
| **Národní knihovna ČR – X-Server** (`aleph.nkp.cz/X`) | ❌ HTTP 403 „Access from IP address … not allowed“ | Přístup jen pro povolené IP | Nepoužitelné bez dohody s NK |
| **NK ČR – Z39.50** (`aleph.nkp.cz:9991`, báze `nkc-utf`/`skc-utf`) | ⚠️ neověřeno (vyžaduje Z39.50 klienta, ne HTTP) | Dle veřejných návodů pro knihovny anonymní čtení, MARC21 | Možný budoucí zdroj českých metadat – nutný samostatný spike |
| **Databáze knih** (databazeknih.cz) | ℹ️ žádné veřejné API; `robots.txt` scraping formálně nezakazuje | Obsah (anotace, hodnocení) je chráněn – scraping = právní a provozní riziko | **Nepoužívat** |

## Detaily testů

### Open Library – ISBN
`GET /api/books?bibkeys=ISBN:9788024606835&format=json&jscmd=data` → 200, ~250 ms, název, autoři, počet stran,
nakladatel, odkazy na obálky. `GET /isbn/9788024606835.json` → 200 (~1,1 s), obsahuje klíč díla `works[0]`.
Odpovědi jsou uloženy jako fixtures v `prototype/test/fixtures/` (včetně času nahrání).

**Zjištěné problémy kvality dat (otevřeně):**
1. ISBN s prefixem 978-80 (Česko/Slovensko) **není** zárukou češtiny – `9788024606835` je anglický překlad Saturnina (Karolinum).
2. Pro ISBN `9780000000002` vrací `/api/books` jiný záznam („The three voices of poetry“) než `/isbn` („ASTRAL“). Prototyp proto přebírá Work jen při shodě klíče vydání a jinak nastaví `inconsistent: true`.
3. Latence je nestabilní: běžně 0,2–1,5 s, ale jeden požadavek trval přes 4 minuty → nutný timeout (prototyp: 15 s) a cache.

### Open Library – pokrytí českých titulů
`research/coverage.mjs`, 18 titulů (klasika i současná česká próza):

- nalezeno **12/18** (67 %), z toho 11 s českým vydáním a ISBN 978-80,
- obálka jen u **7/18** (39 %),
- **nenalezeny** zejm. novější tituly: *Listopád* (Mornštajnová), *Kafe a cigárko*, *Jezero* (Bellová), *Muž, který se nevešel*, *Dědina*, *Hovory s TGM*.

Závěr: Open Library stačí jako první zdroj, ale **ruční zadání knihy (včetně vlastní obálky) musí být plnohodnotná funkce**, ne nouzovka.

### Google Books
Anonymní požadavek (`/books/v1/volumes?q=isbn:…`) vrací 429 s `quota_limit_value: "0"` – bez vlastního klíče nefunguje vůbec.

### ObalkyKnih.cz
`/api/books?multi=[{"isbn":"9788024606835"}]` → 404 s textem o neznámém Refereru. Podle veřejné dokumentace je registrace určena knihovnám
(sigla, schválení správcem). Pro soukromou aplikaci je nejisté, zda bude registrace schválena → v plánu jen jako „pokus o dohodu“.

## Licence a právní rizika
- **Metadata** z Open Library jsou CC0 – lze ukládat (denormalizace jako ve filmoteka).
- **Obálky** jsou autorská díla nakladatelů/grafiků. Zobrazení náhledu z katalogu pro osobní deník je běžná praxe, ale hromadné stahování a
  ukládání obálek do vlastního úložiště je rizikovější → ukládat jen URL, vlastní nahraná fotka obálky je v pořádku pro osobní použití.
- **Texty knih (EPUB/PDF/audio)**: Knihotéka je **deník**, ne čtečka ani úložiště – žádné soubory knih se neukládají ani nesdílejí.
  Hostování e-knih pro více uživatelů by bylo šíření díla bez licence (autorský zákon č. 121/2000 Sb.) a je mimo rozsah.
- **Anotace/recenze z cizích webů** se nepřebírají (Databáze knih, Goodreads) – jen vlastní poznámky uživatele.
- **GDPR**: stejně jako filmoteka – jen username + heslo, data vlastníka chráněna RLS; čtenářské návyky jsou osobní údaje → žádné sdílení bez souhlasu.
