export interface Release {
  version: string;
  date: string | null;
  items: string[];
}

export const APP_VERSION = "1.8.0";
export const BUILD_NUMBER = "19";
export const IS_BETA = APP_VERSION.startsWith("0.");

export const RELEASES: Release[] = [
  {
    version: "1.8.0",
    date: "2026-12-24",
    items: ["Průvodce: v Nastavení najdeš krátké představení toho, co Knihotéka umí."],
  },
  {
    version: "1.7.0",
    date: "2026-12-23",
    items: [
      "Hledání anglických knih používá i katalog Hardcover.",
      "Knihotéka má novou ikonu: sovu, která vykukuje z knihy.",
      "U knih ze série se při přidání vyplní název série a číslo dílu, pokud je Hardcover zná.",
    ],
  },
  {
    version: "1.6.0",
    date: "2026-12-23",
    items: [
      "Právě čtu: rozečtené knihy jsou nahoře v Knihovně a postup posuneš jedním klepnutím.",
      "Série: nový filtr v Knihovně ukáže, kolik dílů máš přečtených a který je na řadě.",
      "Roční cíl: v Kalendáři nastavíš, kolik knih chceš přečíst, a uvidíš, jak na tom jsi.",
      "Citáty a poznámky u knihy. Z My Clippings.txt se uloží všechny výpisky z Kindle, i ke knihám, které už máš.",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-23",
    items: [
      "Hledání knih zase používá i katalog českých knihoven Knihovny.cz. Nejlepší shody jsou nahoře a nesouvisející knihy se neukazují.",
      "Zpětná vazba: v Nastavení napíšeš, co zlepšit nebo opravit.",
      "Obnova ze zálohy v Nastavení doplní chybějící knihy a čtení, nic nepřepíše.",
      "Kniha se čtením se ukládá najednou, výpadek už nenechá jen půlku.",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-11-29",
    items: [
      "Veřejná úvodní stránka (Landing Page) před přihlášením: interaktivní ukázka aplikace pro Desktop i iPhone, přehled hlavních funkcí a jasná informace o soukromém provozu bez veřejné registrace + MIT open-source.",
      "Přihlášení přes čistý Liquid Glass modal přímo z úvodní stránky (včetně podpory přímého odkazu ?login=1).",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-29",
    items: [
      "Vlastní poličky a štítky u knih (books.tags): přidávání štítků v detailu/formuláři a rychlé filtrování poliček v Knihovně.",
      "Rozšířené statistiky „Rok v knihách“ v Kalendáři: měsíční sloupcový graf, nejčtenější autoři, top žánry, nejdelší/nejkratší kniha a průměrné tempo čtení (stran/den).",
      "Export celé knihovny v Nastavení: jednokliková záloha do JSON nebo tabulky pro Excel (CSV s UTF-8 BOM).",
    ],
  },
  {
    version: "1.2.1",
    date: "2026-11-29",
    items: [
      "Kompletní české README.md ve stylu Filmotéky s demo ukázkami aplikace pro počítač i iPhone (docs/screenshots/).",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-29",
    items: [
      "Nový importér knih z Kindle a Goodreads (Nastavení → Import z Kindle / Goodreads): podporuje Goodreads CSV, Amazon Kindle GDPR CSV i My Clippings.txt.",
      "Automatická detekce duplicit proti stávající knihovně, výběr knih v náhledu a volitelné dohledání ostrých obálek i metadat přes Apple Books a Knihovny.cz.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-29",
    items: [
      "Napojeno oficiální Apple Books API (country=cz, zdarma bez klíče) jako primární zdroj ostrých 600×900 Retina obálek při vyhledávání i skenování ISBN.",
      "V detailu knihy přibyla volba „Vyhledat obálku online“ pro rychlou výměnu obálky u již uložených knih.",
      "Rozšířena offline cache Service Workeru o obálky z Apple Books CDN (*.mzstatic.com).",
    ],
  },
  {
    version: "1.0.2",
    date: "2026-11-29",
    items: [
      "Ostré obálky knih na Retina displejích: BookCover automaticky načítá vyšší rozlišení pro Google Books (zoom=0 bez edge=curl) i Open Library (-L.jpg) s plynulým fallbackem na původní URL.",
    ],
  },
  {
    version: "1.0.1",
    date: "2026-11-29",
    items: [
      "Opraveno otevírání skeneru čárového kódu na iPhonu (odstraněn kolizní autoFocus na vyhledávacím poli, skener vykreslen přes portal nad všemi vrstvami, kompaktní tlačítka v jednom řádku).",
      "Odstraněn informační text o kombinaci vyhledávacích zdrojů v dialogu Přidat knihu.",
      "Vyladěn Kalendář pro mobilní obrazovky (iPhone): jednořádkový přepínač Kalendář / Časová osa, srovnané karty ročních statistik a kompaktnější buňky kalendáře nad spodní navigací.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-11-28",
    items: [
      "Kalendář a časová osa dočtených knih (TimelineView) s přepínáním pohledů, tlačítkem Dnes, přesností data (den / měsíc / rok) a proklikem do detailu knihy.",
      "Roční statistiky čtení (počet dočtených knih, přečtené strany a průměrné hodnocení) s přepínačem roku i souhrnem za všechny roky.",
      "Service Worker (public/sw.js) a klientská offline cache vázaná na uživatele pro prohlížení uložené knihovny, detailů i kalendáře bez signálu.",
      "PWA ikony (icon.svg, apple-touch-icon.png, icon-maskable-512.png) pro iPhone / iOS Plochu a úprava manifest.json.",
    ],
  },
  {
    version: "0.7.0",
    date: "2026-11-28",
    items: [
      "Vlastní fotka obálky knihy při přidání, úpravě i přímo z detailu knihy (výběr z galerie nebo vyfocení na iPhonu).",
      "Klientská komprese přes Canvas na WebP / JPEG (max. 800×1200 px, limit 2 MB, odstranění EXIF metadat) s českými chybovými hláškami i pro HEIC/HEIF.",
      "Nová SQL migrace Supabase Storage bucketu covers s RLS politikami izolovanými podle uživatele a PGlite testy.",
      "Automatický rollback a best-effort úklid nahrazených nebo smazaných vlastních obálek bez osiřelých souborů.",
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-28",
    items: [
      "Plná správa čtení: založení, úprava i smazání záznamu (Rozečteno / Dočteno / Odloženo), průběh stran i procent s obousměrným přepočtem a přesnost data dočtení (den / měsíc / rok).",
      "Vlastní český kalendář (DatePicker) v Liquid Glass stylu, výběr místa čtení z profilu, hodnocení 1–10 a poznámky.",
      "Plný detail knihy (BookDetailView): metadata, anotace, aktivní čtení s rychlým posunem stran, statistiky, historie čtení, propojení dílů série a úprava knihy.",
      "Rozšířená Knihovna: filtr Odloženo, 7 způsobů řazení, vyhledávání včetně ISBN s pomlčkami, ukazatel průběhu na obálkách a uložení předvoleb v prohlížeči.",
    ],
  },
  {
    version: "0.5.0",
    date: "2026-11-28",
    items: [
      "Skenování čárových kódů (EAN-13 / Bookland ISBN-13) zadní kamerou přes ZXing s úpravou pro iOS Safari / PWA.",
      "Plnohodnotný ruční fallback „Zadat ISBN ručně“ při odmítnutí kamery nebo bez HTTPS s vyhledáním i přechodem do formuláře.",
      "Plná validace ISBN-10 (včetně X) a ISBN-13 včetně kontroly kontrolní číslice a českých chybových hlášek.",
    ],
  },
  {
    version: "0.4.0",
    date: "2026-11-28",
    items: [
      "Serverová route /api/books s vícezdrojovým vyhledáváním (Knihovny.cz + Google Books + Open Library) podle názvu, autora i ISBN.",
      "Přidání knihy z výsledků vyhledávání s automatickým předvyplněním obálky, žánrů, stran i anotace, plus plnohodnotný ruční formulář.",
      "Živá Knihovna a seznam Chci číst (mřížka/seznam, filtry, vyhledávání, řazení, rychlý detail knihy).",
      "Sdílení Supabase projektu s Filmotékou (@users.filmoteka.app a oddělený sloupec profiles.book_places).",
    ],
  },
  {
    version: "0.3.0",
    date: "2026-11-28",
    items: [
      "Kostra webové PWA aplikace Knihotéka (Next.js 15, Liquid Glass vzhled pro PC i iPhone).",
      "Přihlášení jménem a heslem, uživatelské profily, vlastní místa čtení a správa uživatelů pro správce.",
      "Keep-alive endpoint s ověřením CRON_SECRET a databázová migrace profilů a rozšířených metadat knih.",
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-28",
    items: [
      "Živé ověření zdrojů: Knihovny.cz (18/18 českých titulů) a Google Books (14/18 obálek).",
      "Adaptéry a agregátor metadat v prototypu se 43 offline testy.",
    ],
  },
  {
    version: "0.1.0",
    date: "2026-11-24",
    items: [
      "Plán realizace Knihotéky, návrh databázového schématu s RLS a ověřovací prototyp Open Library.",
    ],
  },
];
