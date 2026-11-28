export interface Release {
  version: string;
  date: string | null;
  items: string[];
}

export const APP_VERSION = "0.4.0";
export const BUILD_NUMBER = "4";
export const IS_BETA = APP_VERSION.startsWith("0.");

export const RELEASES: Release[] = [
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
