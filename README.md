<div align="center">

<img src="docs/icon.png" alt="Knihotéka" width="112" />

# Knihotéka

**Tvůj osobní čtenářský deník a seznam „Chci číst“.**
Knižní obdoba [Filmotéky](https://github.com/Tomas-Polanek/filmoteka): zaznamenej, co čteš, co jsi dočetl, kolik stran máš za sebou, kde knihu čteš a jak se ti líbila.

[**knihoteka.vercel.app**](https://knihoteka.vercel.app) · Next.js PWA · Supabase · Knihovny.cz · Apple Books

</div>

![Knihovna na počítači](docs/screenshots/desktop-knihovna.webp)

<p align="center">
  <img src="docs/screenshots/iphone-knihovna.webp" alt="Knihovna na iPhonu" width="250" />
  <img src="docs/screenshots/iphone-detail.webp" alt="Detail knihy na iPhonu" width="250" />
  <img src="docs/screenshots/iphone-pridat.webp" alt="Přidání knihy na iPhonu" width="250" />
</p>
<p align="center">
  <img src="docs/screenshots/iphone-kalendar.webp" alt="Kalendář na iPhonu" width="250" />
  <img src="docs/screenshots/iphone-chci-cist.webp" alt="Chci číst na iPhonu" width="250" />
</p>

## Co umí

- **Knihovna a „Chci číst“:** mřížka obálek nebo seznam, filtry (*Vše / Rozečteno / Dočteno / Odloženo / Chci číst*), 7 způsobů řazení a vyhledávání podle názvu, autora, série, žánru i ISBN.
- **Chytré přidání knihy:** vyhledávání přes **Knihovny.cz** (česká metadata, žánry, strany, anotace), **Apple Books** (ostré Retina obálky 600×900), **Google Books** **Open Library** a volitelně **Hardcover** (anglické knihy a série) — nebo plnohodnotný ruční formulář.
- **Sken čárového kódu (ISBN / EAN-13):** skenování zadní stranou knihy přímo kamerou telefonu s fallbackem na ruční zadání ISBN (včetně ISBN-10 a Bookland +2/+5).
- **Detail knihy a průběh čtení:** stav (*Rozečteno / Dočteno / Odloženo*), průběh ve stranách i procentech s rychlými kroky (`+10`, `+25`), datum dočtení s přesností na den / měsíc / rok, hodnocení 1–10, vlastní místa čtení (*Kindle, Domácí knihovna…*), poznámky, opakovaná čtení a stav dílů série.
- **Právě čtu, série a roční cíl:** rozečtené knihy nahoře v Knihovně s posunem postupu jedním klepnutím, přehled sérií s dílem, který je na řadě, a cíl na rok v Kalendáři.
- **Citáty a poznámky:** u knihy ručně nebo z Kindle, včetně strany či pozice.
- **Průvodce aplikací:** šest karet s tím, co Knihotéka umí; znovu jde pustit v Nastavení.
- **Vlastní obálky:** vyfocení/nahrání vlastní obálky s klientskou kompresí do Supabase Storage (bucket `covers` s RLS), nebo výběr ostřejší obálky online přímo z detailu knihy.
- **Kalendář, časová osa a roční statistiky:** měsíční kalendář s miniaturami obálek, časová osa dočtených knih a přehled počtu knih, přečtených stran a průměrného hodnocení za rok i celkem.
- **Import z Kindle a Goodreads:** lokální import z **Goodreads CSV**, **Amazon Kindle GDPR CSV** i **`My Clippings.txt`** s automatickou detekcí duplicit a doplněním obálek i metadat.
- **Offline PWA na iPhonu i PC:** Service Worker pro čtení uložené knihovny, detailů i kalendáře bez signálu, instalace na plochu iPhonu přes Safari bez App Storu.
- **Soukromé a sdílené účty:** každý uživatel vidí jen svá data (Supabase RLS); podporuje sdílení jednoho Supabase projektu s [Filmotékou](https://github.com/Tomas-Polanek/filmoteka).
- **Vzhled:** responzivní **Liquid Glass** rozhraní (levý Sidebar na PC, spodní navigace na mobilu), světlý / tmavý motiv a volitelná barva akcentu.

<table>
  <tr>
    <td><img src="docs/screenshots/desktop-detail.webp" alt="Detail knihy" /></td>
    <td><img src="docs/screenshots/desktop-kalendar.webp" alt="Kalendář a statistiky" /></td>
  </tr>
  <tr>
    <td align="center">Detail knihy a historie čtení</td>
    <td align="center">Kalendář a roční statistiky</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/desktop-chci-cist.webp" alt="Chci číst" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Chci číst</td>
  </tr>
</table>

## Technologie

| Část | Použito |
|---|---|
| Aplikace | Next.js 15 (App Router), React 19, TypeScript, PWA + Service Worker |
| Data a přihlášení | Supabase (PostgreSQL s RLS, Auth, Storage bucket `covers`, Edge Function `admin`) |
| Knižní zdroje | Knihovny.cz REST API, Apple Books API, Google Books API a Hardcover (volitelné klíče), Open Library přes `/api/books`; Knihovny.cz se ptá přímo prohlížeč, servery Vercelu odmítají |
| Skener ISBN | `@zxing/browser` + `@zxing/library` |
| Hosting | Vercel (automatický deploy z `main` + keep-alive cron), případně Raspberry Pi + Tailscale Funnel |

Struktura:
- `src/` aplikace, komponenty, klientská logika a serverové API routy (`/api/books`, `/api/admin`, `/api/keepalive`)
- `public/` PWA manifest, ikony a Service Worker (`sw.js`)
- `prototype/` ověřovací adaptéry a agregátor knižních API s offline testy nad reálnými fixtures
- `supabase/` databázové migrace (`0001`–`0003`) a PGlite testy izolace dat (RLS + Storage)
- `docs/` a `research/` ověření zdrojů, plán a demo screenshoty do tohoto README (`docs/screenshots/`)

---

## 1. Databáze (Supabase)

1. Supabase Dashboard → **SQL Editor** → postupně spusť migrace v `supabase/migrations/`:
   - `0001_init.sql` (tabulky `books`, `readings`, pohled `library` a RLS)
   - `0002_profiles_and_metadata.sql` (idempotentní profily + oddělený sloupec `profiles.book_places` a rozšířená metadata knih — bezpečně funguje i nad existujícím Supabase projektem Filmotéky)
   - `0003_storage_covers.sql` (Storage bucket `covers` s RLS podle `user_id`)
   - `0004_book_tags.sql` (štítky knih)
   - `0005_health.sql` (funkce `health()` pro keep-alive cron obou aplikací)
   - `0006_save_books.sql` (funkce `save_books()`: kniha i čtení v jedné transakci; bez ní nejde přidat knihu ani čtení)
   - `0007_book_feedback.sql` (zpětná vazba uživatelů, oddělená od Filmotéky)
   - `0008_quotes_goals.sql` (citáty, poznámky a roční cíle)
   - `0009_gifts.sql` (doplňková tabulka; aplikace funguje i bez ní)
2. Pokud sdílíš projekt s Filmotékou, účty i Edge Function `admin` už fungují automaticky.

---

## 2. Lokální spuštění a testy

Vyžaduje Node.js 20+, testy Node.js 22.18+.

```bash
cp .env.example .env.local   # vyplň NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, CRON_SECRET, volitelně GOOGLE_BOOKS_API_KEY a HARDCOVER_API_TOKEN
npm install
npm test                     # 247 offline testů (adaptéry, logika, SW, PGlite RLS + Storage)
npm run dev                  # spustí na http://localhost:3000
```

---

## 3. Nasazení: Vercel

1. Na [vercel.com](https://vercel.com) → **Add New → Project** → repozitář `Tomas-Polanek/knihoteka`.
2. **Environment Variables:**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `CRON_SECRET` (náhodný tajný řetězec pro `/api/keepalive`)
   - `GOOGLE_BOOKS_API_KEY` *(volitelný serverový klíč pro doplňkové obálky a anotace)*
   - `HARDCOVER_API_TOKEN` *(volitelný serverový token z hardcover.app, stačí oprávnění `read:catalog`; platí nejvýš rok)*
3. **Deploy.** `vercel.json` automaticky nastaví keep-alive cron jednou denně.

---

## 4. Instalace na plochu iPhonu (PWA)

1. Otevři **https://knihoteka.vercel.app** v **Safari**.
2. Klepni na **Sdílet** → **Přidat na plochu**.
3. Knihotéka se spouští na celou obrazovku s vlastní ikonou a offline podporou jako nativní aplikace.

---

## Verze

Historie změn je v [CHANGELOG.md](CHANGELOG.md) a přímo v aplikaci v **Nastavení → Co je nového**.
Podrobný plán realizace a ověření knižních zdrojů najdeš v [PLAN.md](PLAN.md) a [docs/OVERENI_ZDROJU.md](docs/OVERENI_ZDROJU.md).

## Licence

Tento projekt je vydán pod licencí [MIT](LICENSE).
