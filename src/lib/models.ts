export type BookSource = "knihovny" | "openlibrary" | "google" | "manual";
export type BookFormat = "print" | "ebook" | "audio";
export type ReadingStatus = "reading" | "finished" | "abandoned";
export type DatePrecision = "day" | "month" | "year";

export interface Book {
  id: number;
  user_id: string;
  source: BookSource;
  ol_work_key: string | null;
  ol_edition_key: string | null;
  isbn13: string | null;
  cnb: string | null;
  title: string;
  authors: string[];
  translator: string | null;
  publisher: string | null;
  publish_year: number | null;
  pages: number | null;
  language: string | null;
  format: BookFormat;
  genres: string[];
  tags?: string[];
  description: string | null;
  cover_url: string | null;
  series: string | null;
  series_index: number | null;
  want_to_read: boolean;
  note: string | null;
  created_at: string;
}

export interface Reading {
  id: number;
  user_id: string;
  book_id: number;
  status: ReadingStatus;
  started_on: string | null;
  finished_on: string | null;
  date_precision: DatePrecision;
  progress_pages: number | null;
  progress_pct: number | null;
  place: string | null;
  rating: number | null;
  note: string | null;
  created_at: string;
}

/** Citát z knihy, nebo vlastní poznámka k ní. */
export interface QuoteInput {
  kind: "quote" | "note";
  text: string;
  page: number | null;
  /** Pozice v Kindle. */
  location: number | null;
}

export interface BookQuote extends QuoteInput {
  id: number;
  user_id: string;
  book_id: number;
  created_at: string;
}

export interface ReadingGoal {
  user_id: string;
  year: number;
  target: number;
}

export interface LibraryItem {
  book_id: number;
  user_id: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  want_to_read: boolean;
  finished_count: number;
  is_reading: boolean | null;
  last_finished: string | null;
  avg_rating: number | null;
  current_page: number | null;
  pages: number | null;
}

export function formatLabel(format: BookFormat): string {
  switch (format) {
    case "ebook":
      return "E-kniha";
    case "audio":
      return "Audiokniha";
    default:
      return "Tištěná";
  }
}

export function statusLabel(status: ReadingStatus): string {
  switch (status) {
    case "reading":
      return "Rozečteno";
    case "finished":
      return "Dočteno";
    case "abandoned":
      return "Odloženo";
  }
}

export function czechPlural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

export const CZECH_MONTHS_STANDALONE = [
  "leden",
  "únor",
  "březen",
  "duben",
  "květen",
  "červen",
  "červenec",
  "srpen",
  "září",
  "říjen",
  "listopad",
  "prosinec",
];

const CZECH_MONTHS_GENITIVE = [
  "ledna",
  "února",
  "března",
  "dubna",
  "května",
  "června",
  "července",
  "srpna",
  "září",
  "října",
  "listopadu",
  "prosince",
];

export function formatDayCzech(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  const [y, m, d] = parts;
  const monthName = CZECH_MONTHS_GENITIVE[m - 1];
  if (!monthName) return isoDate;
  return `${d}. ${monthName} ${y}`;
}

export function formatMonthCzech(year: number, month1Based: number): string {
  const name = CZECH_MONTHS_STANDALONE[month1Based - 1] ?? "";
  return `${name} ${year}`;
}

export { formatMonthFromIso, formatReadingDateCzech } from "./readingLogic.mjs";

export function todayIsoString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type ThemeOption = "system" | "light" | "dark";
export type AccentOption =
  | "owl"
  | "blue"
  | "purple"
  | "pink"
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "teal";

/** `night` je odstín pro tmavý režim, bez něj platí `hex` v obou. */
export const ACCENTS: { id: AccentOption; label: string; hex: string; night?: string }[] = [
  { id: "owl", label: "Sova", hex: "#2f4590", night: "#ffc04d" },
  { id: "blue", label: "Modrá", hex: "#007aff" },
  { id: "purple", label: "Fialová", hex: "#af52de" },
  { id: "pink", label: "Růžová", hex: "#ff2d55" },
  { id: "red", label: "Červená", hex: "#ff3b30" },
  { id: "orange", label: "Oranžová", hex: "#ff9500" },
  { id: "yellow", label: "Žlutá", hex: "#ffcc00" },
  { id: "green", label: "Zelená", hex: "#34c759" },
  { id: "teal", label: "Tyrkysová", hex: "#30b0c7" },
];
