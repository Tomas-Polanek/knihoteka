# Knihotéka – plán realizace

> Knižní obdoba projektu **Filmotéka** (`Tomas-Polanek/filmoteka`, v0.5.2): soukromý čtenářský deník
> a seznam „Chci číst“ pro rodinu, jako PWA na iPhone i PC.

## 1. Verdikt realizovatelnosti

**Realizovatelné – ano, včetně vysokého pokrytí českých knih.**

| Oblast | Hodnocení | Proč |
|---|---|---|
| Architektura, stack, hosting | 🟢 snadné | 1:1 převzetí z Filmotéky (Next.js 15 + Supabase + RLS + Vercel/RPi), ověřeno prototypem schématu |
| Datový model (čtení v čase, vydání vs. dílo, série) | 🟢 vyřešeno | Navrženo a otestováno v `supabase/migrations/0001_init.sql` (6 testů RLS a integrity v PGlite) |
| Česká bibliografická metadata (název, ISBN, žánry, strany, anotace) | 🟢 vyřešeno | **Knihovny.cz REST API** funguje bez klíče a v živém testu (28. 11. 2026) pokrylo **18/18** českých titulů |
| Obálky knih | 🟡 střední | Knihovny.cz obálky neposkytuje; **Google Books API** (s volitelným klíčem) dalo **14/18**, **Open Library** (bez klíče) **7/18** |
| Právní rizika | 🟢 nízká | Pokud zůstane **deníkem** (žádné soubory knih, jen katalogová metadata + URL obálek + vlastní poznámky/fotky) |

Důsledek: Kombinace **Knihovny.cz + (volitelný) Google Books + Open Library** pokryje drtivou většinu českých knih automaticky. **Ruční zadání knihy + sken čárového kódu + vlastní foto obálky** přesto zůstává v MVP od začátku jako plnohodnotná cesta (pro malé náklady, obálky bez Google klíče a vlastní vydání).

Podrobnosti a důkazy: [`docs/OVERENI_ZDROJU.md`](docs/OVERENI_ZDROJU.md).

## 2. Co se přebírá z Filmotéky a co je jinak

Analýza zdrojů `C:\Users\PC\Projects\filmoteka` (Next.js PWA, v0.5.2) a starší SwiftUI verze `C:\Users\PC\filmoteka` (v0.4.0).

| Filmotéka | Knihotéka | Poznámka |
|---|---|---|
| `viewings` (1 datum `watched_on`) | `readings` – stav `reading/finished/abandoned`, `started_on`, `finished_on`, průběh (strana / %) | Kniha se čte týdny; max. jedno rozečtení na knihu (unikátní index) |
| TMDB `tmdb_id` + `media_type` | `books` (vydání: ISBN-13, OL edition) + `ol_work_key` (dílo) | Opakované čtení jiného vydání téhož díla se seskupí přes Work |
| `season` u seriálů | `series` + `series_index numeric` (2.5 = novela) | |
| `watchlist` | `books.want_to_read` | Kniha se do knihovny přidá i bez čtení |
| Pohled `titles` | Pohled `library` (počet dočtení, průměr, rozečteno, aktuální strana) | `security_invoker = true` jako ve Filmotéce |
| `place` (Netflix, kino…) | `place` (knihovna, Kindle, Audiolibrix…) + `format` print/ebook/audio | Vlastní seznam míst v `profiles.places` jako ve Filmotéce |
| TMDB proxy (`/api/tmdb` → Edge Function, whitelist, cache 30 min) | `/api/books` proxy nad Knihovny.cz + Open Library + volitelným Google Books (User-Agent, rate limit, cache, timeout) | Tajný `GOOGLE_BOOKS_API_KEY` jen na serveru v Next.js route |
| Index herců/režisérů | Autoři, překladatel (`by_statement`) | |
| Profily, admin správa účtů, username→interní e-mail, keep-alive cron | beze změny | Převzít migraci `0005` (profiles) a `api/admin`, `api/keepalive` |
| Kalendář, časová osa, Liquid Glass UI, sidebar / tab-bar | beze změny | Kalendář podle `finished_on` |

### Poučení z Filmotéky (opravit hned v Knihotéce)
Při průzkumu kódu Filmotéky jsem našel věci, které nepřebírat:
1. `src/lib/supabase.ts` má jako fallback natvrdo URL a publishable klíč konkrétního projektu → v Knihotéce jen přes `NEXT_PUBLIC_*` proměnné (jinak se omylem připojí k databázi Filmotéky).
2. `api/keepalive` neověřuje `CRON_SECRET`, i když je v `.env.example` → ověřovat hlavičku `Authorization`.
3. Modulové cache (`cachedTitles` apod.) a `localStorage` se nečistí při odhlášení → čistit v `onAuthStateChange`.
4. Chybí Service Worker → přidat základní offline cache (seznam knih jde číst i bez signálu).

## 3. Funkce MVP (verze 0.1 → 1.0)

1. **Přihlášení** – username + heslo (převzato), správa uživatelů adminem.
2. **Knihovna** – mřížka obálek / seznam, filtry (čtu / dočteno / chci číst / nedočteno), řazení, hledání v názvu a autorovi.
3. **Přidání knihy** – tři cesty:
   - vícezdrojové hledání podle názvu/autora (**Knihovny.cz** + volitelně **Google Books** + fallback **Open Library**, česká vydání první),
   - **sken čárového kódu** fotoaparátem (EAN-13 = ISBN-13) → `lookupIsbn`,
   - **ruční formulář** (vždy dostupný, předvyplní se z čehokoli nalezeného) + nahrání fotky obálky do Supabase Storage.
4. **Čtení** – začít číst, aktualizovat stranu/%, dočíst (datum s přesností den/měsíc/rok), hodnocení 1–10, poznámka, „odložit“.
5. **Detail knihy** – metadata, historie čtení, série.
6. **Kalendář a časová osa** dočtených knih, roční statistika (počet knih, stran).
7. **Nastavení** – motiv, akcent, vlastní místa, změna hesla, „Co je nového“.

**Mimo rozsah:** čtečka/úložiště e-knih, sdílení mezi uživateli, přebírání recenzí z Databáze knih.

## 4. Architektura

```mermaid
flowchart LR
  U["PWA (Next.js, iPhone/PC)"] -->|Supabase JS + RLS| DB[("Supabase Postgres: books, readings, profiles")]
  U -->|/api/books| P["Next.js route: agregátor (Knihovny.cz + Google + OL, cache, timeout)"]
  P --> KH["Knihovny.cz REST API (primární CZ, bez klíče)"]
  P -.volitelně s klíčem.-> GB["Google Books API (obálky, anotace)"]
  P --> OL["Open Library API (CC0 fallback, Work/Edition)"]
  U -->|upload fotky obálky| ST[("Supabase Storage, bucket covers, RLS")]
  C["Vercel Cron"] -->|keep-alive + CRON_SECRET| DB
```

- Klienti a agregátor z prototypu (`prototype/src/knihovny.mjs`, `google.mjs`, `openlibrary.mjs`, `aggregate.mjs`)
  se přenesou do `src/lib/` a obalí serverovou route `src/app/api/books/` (stejný vzor jako `api/tmdb`).
- Volání jdou přes server, ne přímo z prohlížeče: společná cache pro všechny uživatele, jednotný `User-Agent` a bezpečné skrytí `GOOGLE_BOOKS_API_KEY`.
- Sken čárového kódu: nativní `BarcodeDetector` **není v Safari na iOS k dispozici** (dle MDN, neověřeno na zařízení) →
  použít knihovnu na bázi ZXing (např. `@zxing/browser`); v kroku 3 nejdřív krátký test na iPhonu.

## 5. Postup realizace

| Krok | Výstup | Odhad |
|---|---|---|
| 0 | ✅ Tento plán + prototyp (ISBN, OL klient, DB schéma s testy) | hotovo |
| 1 | ✅ Kostra: fork struktury Filmotéky (layout, Liquid Glass CSS, auth, profiles, admin, keepalive s `CRON_SECRET`), migrace `0002_profiles_and_metadata.sql` s testy | hotovo (`v0.3.0`) |
| 2 | ✅ `/api/books` proxy + hledání + přidání knihy z výsledku; ruční formulář + živá Knihovna / Chci číst | hotovo (`v0.4.0`) |
| 3 | ✅ Sken čárového kódu (ZXing) + fallback „Zadat ISBN ručně“ a validace ISBN-10/13 | hotovo (`v0.5.0`) |
| 4 | ✅ Čtení: stav, průběh, dočtení, hodnocení; detail knihy; knihovna s filtry | hotovo (`v0.6.0`) |
| 5 | ✅ Obálky: upload do Supabase Storage (bucket `covers`, RLS podle `user_id`), komprese na klientu | hotovo (`v0.7.0`) |
| 6 | ✅ Kalendář/časová osa, statistiky, Service Worker *(živý Vercel deploy mimo rozsah offline zadání)* | hotovo (`v1.0.0`) |
| 7 (volitelně) | Google Books s vlastním klíčem jako druhý zdroj; žádost o registraci na ObalkyKnih.cz; spike Z39.50 NK ČR | dle potřeby |

Každý krok = verze v `package.json` + záznam v `CHANGELOG.md` + commit + tag `v0.x.y`.

## 6. Rizika (otevřeně)

| Riziko | Pravděpodobnost | Dopad | Opatření |
|---|---|---|---|
| Česká kniha není v jednom katalogu (OL 12/18, Google 15/18) | střední | nízký | Primární zdroj **Knihovny.cz** (ověřeno 18/18) + ruční zadání a sken ISBN |
| Chybí obálka (Knihovny.cz bez obálek, OL 7/18) | střední | nízký | Volitelný **Google Books** (14/18 obálek) + vyfocení obálky telefonem → Storage; zástupná obálka |
| Chybná/nekonzistentní data (OL jiná kniha pro ISBN; Knihovny.cz `type=ISN` falešná shoda; Google `OTHER` kódy) | střední | nízký | Validace shody ISBN v adaptérech, příznak `inconsistent` z OL, uživatel vše může upravit před uložením |
| Pomalé externí API (OL > 4 min; Knihovny.cz ~20 s) | střední | střední | Timeout 15 s, TTL cache, tolerance dílčí chyby zdroje v agregátoru + ruční zadání |
| Překročení limitů API | nízká (rodina) | nízký | Rate limiter (3–5 req/s) + serverová cache; Google kvóta ~1 000/den *(dokumentace)* |
| ObalkyKnih/Hardcover nedostupné bez dohody/tokenu | jistá | nízký | Nepočítat s nimi v MVP; NK ČR Z39.50 (ověřeno funkční) není potřeba díky Knihovny.cz |
| Google Books bez klíče nefunguje (ověřeno 429) | jistá | nízký | Volitelný serverový klíč v env, aplikace funguje i bez něj (Knihovny.cz + OL) |
| Sken čárového kódu v iOS PWA | střední | střední | Spike v kroku 3; fallback = ruční psaní ISBN |
| Supabase Free se po 7 dnech uspí | jistá bez cronu | střední | Keep-alive cron (převzít, opravit `CRON_SECRET`) |
| Autorská práva | nízká | vysoký | Žádné soubory knih, jen URL obálek, vlastní fotky jen pro vlastní potřebu |

## 7. Ověřovací prototyp (co dokazuje)

```bash
npm install
npm test                                   # offline testy (ISBN, skener/fallback, Knihovny.cz, Google Books, OL, agregátor, DB schéma + RLS v PGlite)
npm run lookup -- 978-80-246-0683-5        # živé vyhledání podle ISBN v Open Library (síť)
npm run lookup -- --source=knihovny 9788074919404  # živé vyhledání v Knihovny.cz (síť)
npm run lookup -- --source=all 9788024606835       # sloučení ze všech dostupných zdrojů (síť)
```

- `prototype/src/isbn.mjs` – validace a převod ISBN-10/13 (základ pro sken i ruční zadání).
- `prototype/src/knihovny.mjs` – klient Knihovny.cz REST API (preferuje `language:"Czech"` s fallbackem, ověřuje shodu normalizovaného ISBN, parsuje strany, autory, `subjects`, `summary`, `cnb`).
- `prototype/src/google.mjs` – klient Google Books API (vyžaduje `apiKey`, maskuje klíč v cache a chybách, filtruje pouze validní `ISBN_13`/`ISBN_10`, ignoruje `pageCount: 0`, převádí obálky na `https://`).
- `prototype/src/openlibrary.mjs` – klient s User-Agentem, limitem 3 req/s, cache s TTL, timeoutem, normalizací Work/Edition a detekcí nekonzistentních záznamů.
- `prototype/src/aggregate.mjs` – sloučení metadat ze všech tří zdrojů pro předvyplnění v MVP s tolerancí dílčí chyby.
- Všechny adaptéry jsou pokryty offline testy nad **skutečnými** zachycenými odpověďmi (`prototype/test/fixtures/`).
- `supabase/migrations/0001_init.sql` + `supabase/test/` – schéma knih a čtení: izolace uživatelů přes RLS,
  ochrana proti připojení čtení k cizí knize (složený FK), agregace v pohledu `library`, integritní pravidla.
