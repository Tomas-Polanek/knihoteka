# Changelog

## 1.8.0 (2026-12-24)
- **Průvodce (`Tutorial`)**: šest karet o tom, co aplikace umí a jak ji přidat na plochu. Znovu jde pustit v Nastavení.
- **Co je nového** se neukazuje při prvním otevření aplikace v zařízení, jen po aktualizaci.

## 1.7.0 (2026-12-23)
- **Hardcover (`hardcover.mjs`, `/api/books`)**: další zdroj pro anglické knihy, volitelný přes `HARDCOVER_API_TOKEN`. K vydáním z ostatních katalogů doplní sérii, číslo dílu a chybějící obálku. Hledání vrací dílo, ne vydání, proto z něj k cizímu vydání nejde ISBN, rok ani počet stran.
- **Přidání knihy** předvyplní sérii a číslo dílu.
- **Nová ikona**: záložka otočená vzhůru nohama je sova vykukující z knihy (`icon.svg`, `apple-touch-icon.png`, `icon-maskable-512.png`).

## 1.6.0 (2026-12-23)
- **Právě čtu (`ReadingNow`)**: rozečtené knihy nahoře v Knihovně, tlačítka +10 a +25 stran (u audioknih procenta) a Dočíst.
- **Série (`SeriesList`, `summarizeSeries`)**: filtr Série v Knihovně a stav dílů v detailu knihy: kolik je přečteno, co je na řadě a který díl v knihovně chybí.
- **Roční cíl (`GoalCard`, `reading_goals`)**: cíl pro každý rok u statistik v Kalendáři a porovnání s plánem k dnešnímu dni.
- **Citáty a poznámky (`QuotesSection`, `book_quotes`)**: u knihy ručně nebo z My Clippings.txt. Import ukládá všechny výpisky se stranou nebo pozicí, doplní je i ke knihám v knihovně a nezdvojí je.
- **Záloha a obnova** obsahují i citáty a roční cíle. Databáze: `0008_quotes_goals.sql`.

## 1.5.0 (2026-12-23)
- **Hledání knih (`catalogSearch.mjs`, `aggregate.mjs`, `/api/books`)**: Knihovny.cz odmítaly servery Vercelu (HTTP 418), proto se jich ptá přímo prohlížeč a výsledky se slučují v něm. Výsledky jsou seřazené podle shody s dotazem, nesouvisející a zdvojené se vynechají, český překlad od stejného autora zůstane.
- **Zpětná vazba (`0007_book_feedback.sql`, `FeedbackView`)**: formulář v Nastavení a v postranním panelu, správce vidí všechny vzkazy, uživatel své.
- **Obnova ze zálohy (`RestoreScreen`, `restoreBackup.mjs`)**: doplní chybějící knihy a čtení z JSON zálohy, nic nepřepisuje.
- **Uložení knihy i čtení najednou (`0006_save_books.sql`)**: buď se uloží obojí, nebo nic.

## 1.4.0 (2026-11-29)
- **Veřejná landing page před přihlášením (`LandingPage`, `AuthView`, `public/demo/*.webp`)**: nepřihlášení návštěvníci vidí přehlednou Liquid Glass prezentaci Knihotéky s interaktivním přepínačem ukázek (Desktop / iPhone), 6 kartami klíčových funkcí a jasným upozorněním na soukromý provoz bez veřejné registrace (s odkazem na MIT open-source repozitář).
- **Přihlašovací modal**: kliknutím na „Přihlásit se“ (nebo přes URL `?login=1`) se otevře přihlašovací okno nad landing page.

## 1.3.0 (2026-11-29)
- **Vlastní poličky a štítky (`0004_book_tags.sql`, `AddBookModal`, `BookDetailView`, `LibraryView`)**: přidán sloupec `books.tags text[]` s GIN indexem, zadávání vlastních štítků u knihy, zobrazení `#štítků` v detailu a klikatelný filtr štítků v Knihovně.
- **Rozšířené statistiky „Rok v knihách“ (`TimelineView`, `timelineStats.mjs`)**: měsíční sloupcový graf dočtených knih, nejčtenější autoři, top žánry, nejdelší a nejkratší kniha roku a průměrné tempo čtení (stran/den).
- **Export knihovny (`SettingsView`, `exportLibrary.mjs`)**: jednoklikové stažení kompletní zálohy knih a historie čtení jako **JSON** nebo **CSV pro Excel (UTF-8 BOM)**, pokryto unit testy (`exportLibrary.test.mjs`, `v130Features.test.mjs`).

## 1.2.1 (2026-11-29)
- **README a demo ukázky (`README.md`, `docs/screenshots/*.webp`)**: přepsán `README.md` do češtiny ve stylu Filmotéky s odkazem na `knihoteka.vercel.app` a 9 demo screenshoty (počítač i iPhone: Knihovna, Detail knihy, Přidání knihy, Kalendář a roční statistiky, Chci číst).

## 1.2.0 (2026-11-29)
- **Import z Kindle / Goodreads (`Nastavení → Import z Kindle / Goodreads`, `ImportScreen`, `kindleImport.mjs`)**: lokální klientský parser bez omezení počtu knih (limit velikosti souboru 10 MB) podporující **Goodreads CSV**, **Amazon Kindle GDPR CSV** i **My Clippings.txt** z Kindle přes USB.
- **Chytrý import**: automatická detekce duplicit podle ISBN-13 i názvu/autora bez diakritiky, interaktivní výběr knih v náhledu, volitelné automatické dohledání ostrých obálek a metadat přes `/api/books` (Apple Books + Knihovny.cz + Google Books), ukazatel průběhu a unit testy (`src/lib/kindleImport.test.mjs`).

## 1.1.0 (2026-11-29)
- **Apple Books API (`prototype/src/applebooks.mjs` + `/api/books`)**: napojeno bezplatné veřejné Apple Books / iTunes Search API (`country=cz`) bez nutnosti API klíče jako primární zdroj ostrých `600×900` Retina obálek při fulltextovém vyhledávání i skenování ISBN (s párováním podle názvu a autora k českým metadatům z Knihovny.cz).
- **Výběr obálky online (`BookDetailView`)**: nová akce „Vyhledat obálku online“ v detailu knihy pro snadnou výměnu obálky u již uložených knih z galerie nalezených obálek.
- **Offline cache (`swCachePolicy.mjs`, `public/sw.js`, `next.config.mjs`)**: povoleny obálky z Apple Books CDN (`*.mzstatic.com`) a doplněny unit testy v `prototype/test/applebooks.test.mjs`.

## 1.0.2 (2026-11-29)
- **Ostré náhledy obálek (`BookCover`)**: automatické načítání vyššího rozlišení obálek z Google Books (`zoom=0` bez `edge=curl` místo 128px `zoom=1`) a Open Library (`-L.jpg`) pro karty v knihovně i detail knihy, včetně fallbacku na původní URL při chybě nebo prázdném obrázku.

## 1.0.1 (2026-11-29)
- **Oprava skeneru čárového kódu na iPhonu (`AddBookModal`, `BarcodeScannerModal`)**: odstraněn kolizní `autoFocus` z vyhledávacího pole (který na iOS zachytával první klepnutí na tlačítko skeneru), skener je vykreslen přes `createPortal` nad všemi vrstvami (`z-index: 120`) a tlačítka „Skenovat kód“ / „Zadat ISBN“ jsou zarovnána do jednoho řádku.
- **Čistší dialog Přidat knihu**: odstraněn informační text o kombinaci externích vyhledávacích zdrojů.
- **Vyladění mobilního Kalendáře (`TimelineView`, `globals.css`)**: přepínač „Kalendář / Časová osa“ se už nezalamuje na dva řádky, karty ročních statistik mají zarovnané hodnoty v jedné rovině a buňky kalendáře jsou na mobilu kompaktnější (`52px`), aby spodní řádek nezasahoval pod navigaci.

## 1.0.0 (2026-11-28)
- **Kalendář a časová osa (`TimelineView` + `timelineStats.mjs`)**: měsíční kalendář s miniaturami obálek (`BookCover size="mini"`), bočním panelem vybraného dne i knih s přesností na měsíc („Dočteno v tomto měsíci“), časová osa rozdělená podle roků a měsíců včetně samostatné skupiny „Celý rok“ pro přesnost `year`, a proklik do plného detailu knihy (`BookDetailView`).
- **Roční statistiky**: přepínač roku (včetně volby „Všechny roky“) s přehledem počtu dočtených knih, přečtených stran a průměrného hodnocení.
- **Offline PWA režim (`public/sw.js`, `ServiceWorkerRegistrar`, `offlineCache.mjs`, `swCachePolicy.mjs`)**: bezpečné cachování app shellu, `/_next/static/*` a obálek se zákazem cachování `/api/*` a Supabase auth/REST dotazů; uživatelsky izolovaná offline cache v `localStorage` s českým offline bannerem, automatickým obnovením po návratu signálu a promazáním při odhlášení (`CLEAR_RUNTIME_CACHE`).
- **PWA ikony a manifest**: ikony `public/icon.svg`, `public/apple-touch-icon.png` a `public/icon-maskable-512.png` v `public/manifest.json` a `src/app/layout.tsx`.
- **Automatizované testy**: nové unit testy v `src/lib/timelineStats.test.mjs`, `src/lib/offlineCache.test.mjs` a `src/lib/swCachePolicy.test.mjs` (včetně ověření `public/sw.js` v `node:vm`).

## 0.7.0 (2026-11-28)
- **Supabase Storage bucket `covers` (`0003_storage_covers.sql`)**: idempotentní založení veřejného bucketu `covers` (`file_size_limit = 2097152`, `image/webp`, `image/jpeg`, `image/png`) a 4 RLS politik na `storage.objects` izolovaných podle `(storage.foldername(name))[1] = (select auth.uid())::text`.
- **Klientská komprese a validace obálek (`coverImageLogic.mjs` + `coverUpload.ts`)**: kontrola formátu (JPEG, PNG, WebP, HEIC/HEIF) a vstupní velikosti (max. 15 MB), proporcionální zmenšení bez zvětšování (max. 800×1200 px), export přes `<canvas>` do WebP (`0.82`) s JPEG fallbackem na bílém podkladu, ochrana proti limitu 2 MB a české hlášky včetně nápovědy pro HEIC na desktopu.
- **Upload a správa obálek v UI (`AddBookModal`, `BookDetailView`)**: nahrání/vyfocení vlastní obálky s okamžitým náhledem a údajem o velikosti, odložený upload až při uložení bez osiřelých souborů při zrušení, přímá změna/odstranění vlastní obálky v detailu knihy, rollback při chybě DB a best-effort úklid staré vlastní obálky ze Storage.
- **Automatizované testy**: PGlite mock schématu `storage` v `supabase/test/harness.mjs` s testy izolace v `supabase/test/storage.test.mjs` a unit testy v `src/lib/coverImageLogic.test.mjs`.

## 0.6.0 (2026-11-28)
- **Plná správa čtení** (`ReadingModal` + `readingLogic.mjs`): vytváření, úprava i mazání čtení ve stavech `reading` (Rozečteno), `finished` (Dočteno) a `abandoned` (Odloženo), obousměrná synchronizace přečtených stran a procent, přesnost data dočtení (`day` / `month` / `year`), hodnocení `1–10`, výběr místa z `profiles.book_places` (s uložením posledního místa v `localStorage`) a české mapování databázových omezení (`readings_one_active_uq`, kontrola dat).
- **Vlastní český kalendář (`DatePicker`)** v Liquid Glass stylu (týden Po–Ne, omezení `min`/`max`, zvýraznění dneška).
- **Plný detail knihy (`BookDetailView`)** a **úprava knihy (`AddBookModal` s `editingBook`)**: kompletní metadata, rozbalovací anotace, propojení ostatních dílů série, aktivní čtení s progress barem a rychlým posunem stran (`+10`, `+25`, `Dočíst`, `Odložit`), statistiky, historie čtení s potvrzením smazání a přepínač „Chci číst“.
- **Rozšířená Knihovna (`LibraryView` + `libraryLogic.mjs`)**: předání vlastních míst čtení z profilu, filtr **Odloženo**, 7 způsobů řazení s českou kolací, vyhledávání včetně ISBN-13 s pomlčkami, zobrazení průběhu čtení na kartách i v seznamu, perzistence řazení a zobrazení v `localStorage` a obnova pozice scrollu.
- **Automatizované testy**: nové unit testy v `src/lib/readingLogic.test.mjs` a `src/lib/libraryLogic.test.mjs` + rozšířené PGlite testy životního cyklu čtení a RLS v `supabase/test/schema.test.mjs`.

## 0.5.0 (2026-11-28)
- Klientský kamerový skener čárových kódů (`BarcodeScannerModal`) postavený na `@zxing/browser` a `@zxing/library` s preferencí zadní kamery (`facingMode: ideal "environment"`), atributy `playsInline muted autoPlay` pro iOS Safari/PWA, čistým uvolněním streamu a ošetřením chyb oprávnění či ne-HTTPS kontextu.
- Plnohodnotný fallback **„Zadat ISBN ručně“** s okamžitým uvolněním kamery, možností vyhledat knihu podle zadaného ISBN i přejít do ručního formuláře s předvyplněným ISBN.
- Sdílená testovatelná logika `src/lib/isbnScanner.mjs` (nad `prototype/src/isbn.mjs`) s podporou Bookland EAN-13+2/+5, ISBN-10 (včetně `X`), kontrolní číslice a konkrétních českých chybových hlášek, pokrytá novými testy v `src/lib/isbnScanner.test.mjs`.

## 0.4.0 (2026-11-28)
- Serverová route `/api/books` (ověřená přes Supabase Bearer token) napojená na vícezdrojový agregátor **Knihovny.cz + Google Books + Open Library**.
- Modal pro přidání knihy (`AddBookModal`): vyhledávání podle názvu/autora/ISBN s předvyplněním obálky, žánrů, stran a anotace + plnohodnotný ruční formulář a volba „Chci číst“ / „Rovnou začít číst“.
- Živá **Knihovna** a záložka **Chci číst** (`LibraryView` + `BookCover`) napojené na Supabase (`books` + pohled `library`) s mřížkou/seznamem, filtry, řazením a rychlým detailem knihy.
- Podpora sdíleného Supabase projektu s Filmotékou (`@users.filmoteka.app`, idempotentní migrace `0002_profiles_and_metadata.sql` s odděleným sloupcem `profiles.book_places`).

## 0.3.0 (2026-11-28)
- Kostra webové PWA aplikace **Knihotéka** v Next.js 15 + React 19 + TypeScript (responzivní Liquid Glass rozhraní: levý sidebar na PC, spodní navigace na iPhonu, vlastní ikona a `manifest.json`).
- Přihlášení jménem a heslem (`@users.knihoteka.app`), správa profilů, motivu/akcentu, vlastních míst čtení a správa uživatelů pro správce (`/api/admin`).
- Zabezpečený keep-alive endpoint (`/api/keepalive` s ověřením `CRON_SECRET` + `vercel.json` cron) a čisté čtení Supabase proměnných bez natvrdo zapsaných fallbacků.
- Databázová migrace `0002_profiles_and_metadata.sql` (`profiles` s RLS a signup triggerem + rozšíření `books` o zdroj `knihovny`, `genres`, `description`, `cnb`) pokrytá 3 novými PGlite testy (celkem 46/46 testů).

## 0.2.0 (2026-11-28)
- Živé ověření dalších knižních zdrojů nad 18 českými tituly: Knihovny.cz REST API (18/18 českých metadat bez obálek), Google Books API s klíčem (15/18 nalezeno, 14/18 obálek), Hardcover.app (vyžaduje Bearer token) a NK ČR (X-Server 403, SRU `:9991` jen zjednodušený DC XML, Z39.50 `:9991` funkční anonymně přes TCP/BER bez obálek a anotací).
- Přidány průzkumné skripty `research/coverage-knihovny.mjs` a `research/coverage-google.mjs`.
- Doplněny adaptéry v `prototype/src/`: klient **Knihovny.cz** (`knihovny.mjs`), klient **Google Books** (`google.mjs` s maskováním API klíče) a vícezdrojový agregátor (`aggregate.mjs` + volitelné přepínače v `prototype/scripts/lookup.mjs`).
- Přidány reálné zachycené fixtures (`prototype/test/fixtures/knihovny/` a `google/`) a 24 nových offline testů (`knihovny.test.mjs`, `google.test.mjs`, `aggregate.test.mjs`); celkem 43 offline testů.
- Aktualizována dokumentace `docs/OVERENI_ZDROJU.md` a plán `PLAN.md` (doporučení pro předvyplnění knih v MVP a právní/licenční poznámky).

## 0.1.0 (2026-11-24)
- Plán realizace Knihotéky (knižní obdoby Filmotéky) včetně verdiktu realizovatelnosti a rizik.
- Živé ověření knižních zdrojů: Open Library, Google Books, ObalkyKnih.cz, NK ČR, Databáze knih.
- Ověřovací prototyp: validace ISBN, klient Open Library (limit, cache, timeout, kontrola konzistence dat).
- Návrh databáze (knihy, čtení, přehled knihovny) s testy zabezpečení RLS.
