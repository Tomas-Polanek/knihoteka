# Knihotéka – plán realizace

> Knižní obdoba projektu **Filmotéka** (`Tomas-Polanek/filmoteka`, v0.5.2): soukromý čtenářský deník
> a seznam „Chci číst“ pro rodinu, jako PWA na iPhone i PC.

## 1. Verdikt realizovatelnosti

**Realizovatelné – ano, s jednou zásadní výhradou: českých metadat je málo.**

| Oblast | Hodnocení | Proč |
|---|---|---|
| Architektura, stack, hosting | 🟢 snadné | 1:1 převzetí z Filmotéky (Next.js 15 + Supabase + RLS + Vercel/RPi), ověřeno prototypem schématu |
| Datový model (čtení v čase, vydání vs. dílo, série) | 🟢 vyřešeno | Navrženo a otestováno v `supabase/migrations/0001_init.sql` (6 testů RLS a integrity v PGlite) |
| Vyhledání knihy / ISBN | 🟡 střední | Open Library funguje bez klíče, ale pokrývá jen ~2/3 českých titulů a obálky ~40 % |
| České obálky a anotace | 🔴 slabé | ObalkyKnih.cz i NK ČR jsou bez registrace/povolené IP nedostupné, Google Books chce vlastní klíč |
| Právní rizika | 🟢 nízká | Pokud zůstane **deníkem** (žádné soubory knih, jen metadata CC0 + vlastní poznámky) |

Důsledek: **ruční zadání knihy + sken čárového kódu + vlastní foto obálky** musí být v MVP od začátku.
Externí API jsou „pomocník“, ne zdroj pravdy – na rozdíl od Filmotéky, kde TMDB pokrývá prakticky vše.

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
| TMDB proxy (`/api/tmdb` → Edge Function, whitelist, cache 30 min) | `/api/books` proxy nad Open Library (User-Agent, limit 3 req/s, cache, timeout) | Bez tajného klíče – stačí Next.js route, Edge Function netřeba |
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
   - hledání podle názvu/autora (Open Library, česká vydání první),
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
  U -->|/api/books| P["Next.js route: OL klient (UA, 3 req/s, cache, timeout)"]
  P --> OL["Open Library API (CC0)"]
  P -.volitelně s klíčem.-> GB["Google Books API"]
  U -->|upload fotky obálky| ST[("Supabase Storage, bucket covers, RLS")]
  C["Vercel Cron"] -->|keep-alive + CRON_SECRET| DB
```

- Klient Open Library z prototypu (`prototype/src/openlibrary.mjs`) se přenese do `src/lib/openlibrary.ts`
  a obalí route `src/app/api/books/[...path]/route.ts` s whitelistem cest (stejný vzor jako `api/tmdb`).
- Volání jdou přes server, ne přímo z prohlížeče: společná cache pro všechny uživatele a jeden identifikovaný User-Agent.
- Sken čárového kódu: nativní `BarcodeDetector` **není v Safari na iOS k dispozici** (dle MDN, neověřeno na zařízení) →
  použít knihovnu na bázi ZXing (např. `@zxing/browser`); v kroku 3 nejdřív krátký test na iPhonu.

## 5. Postup realizace

| Krok | Výstup | Odhad |
|---|---|---|
| 0 | ✅ Tento plán + prototyp (ISBN, OL klient, DB schéma s testy) | hotovo |
| 1 | Kostra: fork struktury Filmotéky (layout, Liquid Glass CSS, auth, profiles, admin, keepalive s `CRON_SECRET`), nový Supabase projekt, migrace `0001_init.sql` + profiles | 1 večer |
| 2 | `/api/books` proxy + hledání + přidání knihy z výsledku; ruční formulář | 1–2 večery |
| 3 | Sken čárového kódu (ZXing) – **nejdřív spike na iPhonu v Safari/PWA** | 1 večer |
| 4 | Čtení: stav, průběh, dočtení, hodnocení; detail knihy; knihovna s filtry | 2 večery |
| 5 | Obálky: upload do Supabase Storage (bucket `covers`, RLS podle `user_id`), komprese na klientu | 1 večer |
| 6 | Kalendář/časová osa, statistiky, Service Worker, Vercel deploy + cron → **v1.0.0** | 1–2 večery |
| 7 (volitelně) | Google Books s vlastním klíčem jako druhý zdroj; žádost o registraci na ObalkyKnih.cz; spike Z39.50 NK ČR | dle potřeby |

Každý krok = verze v `package.json` + záznam v `CHANGELOG.md` + commit + tag `v0.x.y`.

## 6. Rizika (otevřeně)

| Riziko | Pravděpodobnost | Dopad | Opatření |
|---|---|---|---|
| Česká kniha není v Open Library (ověřeno 6/18 nenalezeno) | vysoká | střední | Ruční zadání jako plnohodnotná cesta; sken ISBN předvyplní aspoň ISBN |
| Chybí obálka (ověřeno 11/18 bez obálky) | vysoká | nízký | Vyfocení obálky telefonem → Storage; zástupná obálka s názvem |
| Chybná data v OL (ověřeno: dva endpointy vrací různé knihy pro jedno ISBN; 978-80 ≠ čeština) | střední | nízký | Příznak `inconsistent`, uživatel vždy vidí a může upravit před uložením |
| OL pomalá/nedostupná (ověřeno: jeden dotaz > 4 min) | střední | střední | Timeout 15 s, cache, chybová hláška s nabídkou ručního zadání |
| Překročení limitů OL | nízká (rodina) | nízký | 3 req/s limiter + cache na serveru |
| ObalkyKnih/NK ČR nedostupné bez dohody | jistá | střední | Nepočítat s nimi v MVP; případně požádat o přístup |
| Google Books bez klíče nefunguje (ověřeno 429) | jistá | nízký | Volitelný klíč v env, aplikace funguje i bez něj |
| Sken čárového kódu v iOS PWA | střední | střední | Spike v kroku 3; fallback = ruční psaní ISBN |
| Supabase Free se po 7 dnech uspí | jistá bez cronu | střední | Keep-alive cron (převzít, opravit `CRON_SECRET`) |
| Autorská práva | nízká | vysoký | Žádné soubory knih, jen URL obálek, vlastní fotky jen pro vlastní potřebu |

## 7. Ověřovací prototyp (co dokazuje)

```bash
npm install
npm test                                   # 19 offline testů (ISBN, OL klient nad reálnými odpověďmi, DB schéma + RLS v PGlite)
npm run lookup -- 978-80-246-0683-5        # živé vyhledání podle ISBN (síť)
npm run lookup -- "Válka s mloky Čapek"    # živé fulltextové hledání (síť)
```

- `prototype/src/isbn.mjs` – validace a převod ISBN-10/13 (základ pro sken i ruční zadání).
- `prototype/src/openlibrary.mjs` – klient s User-Agentem, limitem 3 req/s, cache s TTL, timeoutem, normalizací Work/Edition
  a detekcí nekonzistentních záznamů. Testy běží nad **skutečnými** odpověďmi nahranými `npm run fixtures`.
- `supabase/migrations/0001_init.sql` + `supabase/test/` – schéma knih a čtení: izolace uživatelů přes RLS,
  ochrana proti připojení čtení k cizí knize (složený FK), agregace v pohledu `library`, integritní pravidla.
