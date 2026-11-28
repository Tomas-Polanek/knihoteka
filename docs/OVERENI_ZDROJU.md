# Ověření zdrojů dat (živé testy 24. 11. 2026 a 28. 11. 2026)

Všechny níže uvedené výsledky označené jako **živě ověřeno** byly získány skutečnými HTTP/TCP požadavky z domácí sítě skripty v [`research/`](../research) a [`prototype/scripts/`](../prototype/scripts) (první kolo `24. 11. 2026` bez API klíčů; druhé kolo `28. 11. 2026` s `GOOGLE_BOOKS_API_KEY` v `.env`, jehož hodnota se nikde nevypisuje). Údaje převzaté pouze z veřejné dokumentace nebo webového vyhledávání a neověřené vlastním měřením jsou výslovně označeny jako *(dokumentace)*.

## Souhrn

| Zdroj | Výsledek živého testu | Podmínky / limity | Role v Knihotéce (MVP) |
|---|---|---|---|
| **Knihovny.cz REST API** (`www.knihovny.cz/api/v1`) | ✅ **Živě ověřeno (28. 11. 2026):** `18/18` českých titulů nalezeno (`18/18` `isbns` – 17/18 standardních ISBN-10/13 + 1 interní kód `9990004156548` u *Švejka*, `18/18` žánrů, `18/18` stran, `18/18` anotací, `16/18` ČNB); **0 obálek** (ověřeno ve Swaggeru i `rawData`) | Veřejné JSON API bez klíče a registrace; doporučený `User-Agent`, v prototypu limit 3 req/s + cache + timeout 15 s (vyhledávač výjimečně pomalý ~20 s) | **1. Primární zdroj** pro česká bibliografická metadata (název, autoři, ISBN, žánry, anotace, strany, ČNB) |
| **Google Books API** (`googleapis.com/books/v1/volumes`) | ✅ **Živě ověřeno (28. 11. 2026)** s API klíčem: `15/18` nalezeno, **`14/18` s obálkou**, `13/18` s žánrem, `15/18` se stranami, `12/18` s anotací, reálné ISBN u `12/18` (+3 `OTHER`). Bez klíče ❌ HTTP 429 `quota_limit_value: 0` (24. 11. 2026) | Nutný vlastní serverový API klíč z Google Cloud; dle dokumentace bezplatná kvóta ~1 000 dotazů/den *(dokumentace, neověřeno zátěží)*; ToS: zákaz přeprodeje, povinná atribuce | **2. Doplňkový zdroj (volitelný s klíčem)** – klíčový pro **obálky** a doplňkové anotace |
| **Open Library** (`openlibrary.org`) | ✅ **Živě ověřeno (24. 11. 2026):** HTTP 200, bez klíče, JSON, `12/18` českých titulů, `7/18` s obálkou; CORS `*` na `/isbn` | Doporučený `User-Agent` s kontaktem; dle dokumentace ~1 req/s anonymně, ~3 req/s s identifikací; Covers API podle ISBN 100 req / 5 min / IP *(dokumentace, neověřeno zátěží)*. Data CC0 | **3. Bezklíčový fallback** (dílo `workKey`, překladatel `byStatement`, obálky při absenci Google klíče) |
| **NK ČR – Z39.50 / SRU / OAI-PMH / X-Server** (`aleph.nkp.cz`) | ⚠️ **Živě ověřeno (28. 11. 2026):** X-Server ❌ 403 (IP whitelist); HTTPS SRU ❌ 404; YAZ SRU `:9991` s `x-pquery` jen zjednodušený `<dc-record>` bez žánrů/anotací/obálek; OAI-PMH ✅ 200 (jen dávkový harvest); Z39.50 `:9991` ✅ anonymně TCP/BER MARC21 (bez anotace `520` a bez obálky) | Anonymní TCP port `9991`, ale binární ASN.1 BER + ISO 2709 MARC21 není vhodný pro serverless/Next.js; data NK ČR jsou již obsažena v REST API Knihovny.cz | **Nepoužívat v MVP** (nahrazeno JSON API Knihovny.cz) |
| **Hardcover.app GraphQL** (`api.hardcover.app/v1/graphql`) | ❌ **Živě ověřeno (28. 11. 2026):** `POST` bez tokenu vrací HTTP 400 (`No Authorization header`); webová dokumentace/podmínky vrací pro `fetch` HTTP 403 (Cloudflare) | Vyžaduje osobní Bearer token z uživatelského účtu; dle vyhledané dokumentace limit ~60 req/min (burst 10), krátká cache a zákaz použití pro LLM *(dokumentace)* | **Nepoužívat v MVP** (vyžaduje osobní token, přísná pravidla cache a zaměření na EN knihy) |
| **ObalkyKnih.cz** (`cache.obalkyknih.cz/api/books`) | ❌ **Živě ověřeno (24. 11. 2026):** HTTP 404 „Unknown referer. You need to sign up … and provide your catalog URL“ | Služba pro registrované **knihovny** (sigla, schválený Referer, zákaz ukládání obálek) *(dokumentace)* | Nepočítat s ní v MVP (lze zkusit registraci později) |
| **Databáze knih** (`databazeknih.cz`) | ℹ️ **Ověřeno (24. 11. 2026):** žádné veřejné API; `robots.txt` scraping formálně nezakazuje | Obsah (anotace, hodnocení) je autorsky chráněn – scraping představuje právní a provozní riziko | **Nepoužívat** |

---

## Detaily živých testů

### 1. Knihovny.cz REST API (`28. 11. 2026`)
Použité dotazy a skripty:
- `GET https://www.knihovny.cz/api/v1?swagger` → **HTTP 200**, OpenAPI 3 JSON (`82 158 B`).
- `node research/coverage-knihovny.mjs` (18 českých titulů, `type=AllFields`, `filter[]=record_format_facet_mv:"0/BOOKS/"`, `filter[]=language:"Czech"`, `limit=5`).
- Srovnávací dávkový běh **bez** filtru `language:"Czech"` a přímé dotazy podle ISBN (`lookfor=9788024606835`, `9788074919404`, `9780000000002`, `9789999999999`) + `/api/v1/record?id=...`.

**Naměřené pokrytí (18 českých titulů, živě 28. 11. 2026):**
- **S filtrem `language:"Czech"`:** **18/18 nalezeno** | **18/18 `isbns`** (17/18 standardních ISBN-10/13 + 1 interní knihovní kód `9990004156548` u *Osudů dobrého vojáka Švejka*) | **18/18 žánrů/témat (`subjects`)** | **18/18 stran (`physicalDescriptions`)** | **18/18 anotací (`summary`)** | **16/18 `cnb`** | 0 chyb.
- **Bez filtru `language:"Czech"`:** v prvním dávkovém běhu `17/18` (`Hovory s TGM / Čapek` vrátilo po `20 103 ms` prázdnou odpověď `hits=0`; při okamžitém opakování stejného dotazu vrátilo **HTTP 200** za `1 051 ms` s `hits=1655` → celkově **18/18** dostupných). Bez jazykového filtru však výrazně klesá relevance u překládaných českých knih – např. pro *Hanu* vybral cizojazyčný finský překlad (`978-952-65206-0-5`, bez anotace) a pro *Žítkovské bohyně* slovenský překlad (`978-80-222-0761-4`).
- **Obálky:** V celém OpenAPI schématu `Record` ani v objektu `rawData` konkrétního záznamu (`mkor.222365`) **neexistuje pole pro URL obálky**. Knihovny.cz proto obálky neposkytuje.

**Zjištěné datové a chování zvláštnosti (ošetřeno v `prototype/src/knihovny.mjs`):**
1. `type=ISN` není ve Swaggeru uveden a pro neexistující/dummy ISBN `9780000000002` vrátil falešnou shodu jiného ISBN (`978-80-7027-315-9`). Adaptér proto při `lookupIsbn()` striktně kontroluje shodu normalizovaného `toIsbn13()` v `isbns` / `cleanIsbn`.
2. `isbns` obsahují ISBN-10 bez pomlček (`"8024606836"`), pomlčky i poznámky v závorce (`"80-86207-66-8 (váz.)"`), vzácně interní kódy (`999...`).
3. `authors.primary` je buď prázdné pole `[]`, nebo objekt `{ "Alena Mornštajnová, 1963-": [] }`.
4. `cnb` je řetězec (`"cnb002883522"`), nikoli pole; `subjects` bývá pole polí řetězců `[["..."], ["..."]]`; `languages` bývá `[]` i při filtrování na češtinu.
5. `physicalDescriptions` vyžaduje opatrné parsování počtu stran (např. `"306 stran ; 20 cm"`, `"247 s. : il."`, `"1 online zdroj (310 stran)"`, `"657"`).
6. Optimální vyhledávací strategie: preferovat `filter[]=language:"Czech"` a provést záložní dotaz bez jazykového filtru pouze při `0` výsledcích (pro cizojazyčné knihy).

---

### 2. Google Books API (`24. 11. 2026` a `28. 11. 2026`)
Použité dotazy a skripty:
- `24. 11. 2026` (bez klíče): `GET /books/v1/volumes?q=isbn:...` → HTTP 429 `quota_limit_value: "0"`.
- `28. 11. 2026` (s klíčem z `.env`): `node --env-file=.env research/coverage-google.mjs` (18 titulů, `q=intitle:...+inauthor:...&langRestrict=cs&maxResults=5`) + živé dotazy `q=isbn:9788075770813`, `q=isbn:9788024606835`, `q=isbn:9788099999993`, `q=isbn:9788098765438`.

**Naměřené pokrytí (`coverage-google.mjs`, živě 28. 11. 2026):**
- **18 titulů | nalezeno 15 (83 %) | s obálkou 14 (78 %) | s žánrem (`categories`) 13 (72 %) | se stranami 15 (83 %) | s anotací 12 (67 %)**.
- **Důležitá korekce k ISBN:** Skript `coverage-google.mjs` započítal jako „s ISBN 15“ i 3 tituly (*Spalovač mrtvol*, *Osudy dobrého vojáka Švejka*, *Smrt krásných srnců*), u nichž Google vrátil pouze knihovní čárový kód typu `OTHER` (`IND:30000086899790`, `UOM:39015034654783`, `IND:39000004034760`). Reálné `ISBN_13`/`ISBN_10` mělo **12/18 (67 %)** vybraných výsledků.
- Nenalezeny byly 3 české tituly (*Kafe a cigárko*, *Muž, který se nevešel*, *Dědina*).

**Zjištěné zvláštnosti polí (ošetřeno v `prototype/src/google.mjs`):**
1. `industryIdentifiers` může obsahovat jen `type: "OTHER"` (`STANFORD:...`, `IND:...`, `UOM:...`) i u správně nalezené knihy podle ISBN (živě ověřeno na *Saturninovi* `9788024606835`). Adaptér filtruje `isbn13` striktně na `ISBN_13` a `ISBN_10` (ignoruje `OTHER`), ale u `lookupIsbn` přijme záznam bez konfliktního cizího ISBN.
2. `pageCount` může být `0` (živě ověřeno na `9788099999993` i na vietnamském vydání *Hany*) → brát jen `pageCount > 0`.
3. `imageLinks.thumbnail` a `smallThumbnail` používají schéma `http://books.google.com/...` → v aplikaci převádět na `https://`.
4. Při `totalItems: 0` chybí v JSON odpovědi pole `items`.
5. API klíč se předává v query parametru `?key=...`, proto jej adaptér drží jen na serveru, ukládá cache klíče bez `key=` a v chybových hláškách klíč maskuje (`REDACTED`).

---

### 3. Open Library (`24. 11. 2026`)
- `GET /api/books?bibkeys=ISBN:9788024606835&format=json&jscmd=data` → HTTP 200 (~250 ms), `GET /isbn/9788024606835.json` → HTTP 200 (~1,1 s).
- `research/coverage.mjs` (18 titulů): nalezeno **12/18** (67 %), obálka **7/18** (39 %). Nenalezeny hlavně současné české tituly (*Listopád*, *Kafe a cigárko*, *Jezero*, *Muž, který se nevešel*, *Dědina*, *Hovory s TGM*).
- **Problémy kvality dat:** prefix `978-80` není zárukou češtiny (`9788024606835` je anglický překlad *Saturnina*); pro `9780000000002` vrací `/api/books` jinou knihu než `/isbn` (prototyp nastavuje `inconsistent: true`); ojedinělá latence přes 4 minuty → nutný timeout 15 s a cache.

---

### 4. Národní knihovna ČR – X-Server, SRU, OAI-PMH, Z39.50 (`28. 11. 2026`)
- **Aleph X-Server** (`https://aleph.nkp.cz/X?op=find&base=nkc01&request=wti=Saturnin`): HTTP 200 s HTML chybou `Error 403 Forbidden — Access from IP address ... not allowed` (IP whitelist).
- **HTTPS SRU** (`https://aleph.nkp.cz/sru?...`): HTTP 404 Not Found.
- **YAZ GFS HTTP/SRU na portu 9991** (`http://aleph.nkp.cz:9991/NKC-UTF`):
  - CQL `query=...` → diagnostika `info:srw/diagnostic/1/11` (*Unsupported query type*).
  - PQF `x-pquery=@attr 1=7 9788024606835` bez `recordSchema` → HTTP 200 XML (`numberOfRecords: 1`), ale vrací jen chudý `<dc-record>` bez žánrů, anotace a obálky; jakékoli `recordSchema` (`marcxml`, `marc21`, `dc`) vrací diagnostiku `1/66` (*Illegal element set name*).
- **OAI-PMH 2.0** (`https://aleph.nkp.cz/OAI`): HTTP 200 XML (`Identify`, `ListRecords&metadataPrefix=marc21&set=NKC`), ale slouží jen pro dávkové sklízení celého katalogu.
- **Z39.50 TCP + ASN.1 BER** (`aleph.nkp.cz:9991`, báze `NKC-UTF` / `NKC`): živě ověřeno anonymně (`Init` + `Search` pro *Válka s mloky*, `9788024606835`, `9788074919404`). Vrací surový MARC21 (pole `015` ČNB, `020` ISBN, `300` strany, `655` žánry, `856` odkaz na NDK), ale používá indefinite-length BER (`0x80`), **neobsahuje anotaci (`520`) ani obálky** a vyžaduje přímý TCP socket (nevhodné pro Next.js/Vercel). Navíc stejná katalogová data již poskytuje REST API **Knihovny.cz**.

---

### 5. Hardcover.app GraphQL API (`28. 11. 2026`)
- Živý `POST https://api.hardcover.app/v1/graphql` (bez hlavičky `Authorization`) vrací **HTTP 400 Bad Request** s hlavičkou `www-authenticate: Bearer realm="hardcover", error="invalid_request", error_description="No Authorization header"` a tělem `{"error":"invalid_request","error_description":"No Authorization header"}`.
- Dokumentace (`docs.hardcover.app`, `hardcover.app/terms`) vrací pro přímý automatizovaný `fetch` **HTTP 403** (Cloudflare ochrana).
- *(Dokumentace, neověřeno živě)*: Vyžaduje osobní Bearer token v `Authorization`, uvádí limit ~60 req/min (burst 10), krátkou povolenou dobu cache a zákaz předávání dat do LLM/AI modelů.

---

### 6. ObalkyKnih.cz (`24. 11. 2026`)
- `GET https://cache.obalkyknih.cz/api/books?multi=[{"isbn":"9788024606835"}]` → HTTP 404 s textem o neznámém `Referer`. Registrace je určena primárně knihovnám (sigla, schválený katalog).

---

## Licence, podmínky použití a právní rizika

- **Knihovny.cz / CPK a NK ČR:** Katalogová bibliografická metadata (název, autoři, ISBN, rozsah stran, ČNB, předmětová hesla) jsou veřejně přístupná přes otevřené API portálu Knihovny.cz; anotace (`summary`) vázané na nakladatelské popisy však mohou podléhat autorské ochraně, proto je v Knihotéce ukládáme pouze pro osobní potřebu uživatele v soukromém deníku (nikoli pro veřejný portál) a nekopírujeme žádné cizí recenze.
- **Google Books API:** Podléhá Google APIs Terms of Service *(dokumentace)* – bezplatné použití pro osobní/nekomerční aplikaci vyžaduje dodržení atribuce, zákaz zpoplatnění/přeprodeje dat a zákaz hromadného stahování či obcházení limitů. Klíč `GOOGLE_BOOKS_API_KEY` musí zůstat výhradně na serveru.
- **Open Library:** Metadata jsou pod licencí **CC0** (volné dílo) – lze bezpečně ukládat a denormalizovat v DB.
- **Hardcover.app:** *(Dokumentace)* Vyžaduje osobní token, omezuje cacheování dat a výslovně zakazuje využití v LLM/AI pipeline.
- **Obálky:** Obálky jsou autorská díla nakladatelů/grafiků. Pro osobní čtenářský deník ukládáme primárně **URL náhledu** (Google Books / Open Library); vlastní nahraná fotografie obálky do soukromého Supabase Storage (chráněného RLS) je určena jen pro vlastní potřebu majitele účtu.
- **Texty knih (EPUB/PDF/audio):** Knihotéka je **deník**, ne čtečka ani úložiště – žádné soubory knih se neukládají ani nesdílejí (autorský zákon č. 121/2000 Sb.).
- **GDPR:** Jen `username` + heslo (jako ve Filmotéce), data vlastníka chráněna RLS; čtenářské záznamy jsou osobní údaje bez veřejného sdílení.

---

## Doporučení pro předvyplnění knih v MVP

Na základě živého ověření (viz `prototype/src/aggregate.mjs`) doporučujeme vícezdrojové serverové předvyplnění v tomto pořadí:

1. **Knihovny.cz (primární bezklíčový zdroj pro česká data):**
   - Vyplní název, autory, ISBN, nakladatele, rok vydání, **počet stran**, **žánry/témata (`subjects`)**, **českou anotaci (`description`)** a číslo **ČNB**. Pokrytí testovaných českých knih: **18/18**.
2. **Google Books API (volitelný zdroj s klíčem `GOOGLE_BOOKS_API_KEY`):**
   - Slouží primárně k doplnění **URL obálky (`coverUrl`, 14/18)** převedené na `https://` a případně chybějící anotace nebo žánru. Aplikace musí zůstat plně funkční i bez tohoto klíče.
3. **Open Library (bezklíčový fallback):**
   - Doplní klíč díla (`workKey`) a vydání (`editionKey`) pro seskupení opakovaného čtení, překladatele (`byStatement`), příznak nekonzistence (`inconsistent`) a záložní obálku, pokud Google Books klíč není nastaven nebo knihu nenajde.
4. **Ruční zadání + vlastní foto obálky (vždy dostupná cesta):**
   - Každé předvyplněné pole je pouze návrh před uložením do formuláře; uživatel může cokoli upravit nebo knihu zadat ručně a vyfotit obálku telefonem.
