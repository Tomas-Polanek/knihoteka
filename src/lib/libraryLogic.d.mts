import type { Book, Reading } from "./models";

export type LibraryFilterType = "all" | "reading" | "finished" | "want" | "abandoned" | "series";
export type LibrarySortType =
  | "newest"
  | "lastFinished"
  | "rating"
  | "finishedCount"
  | "title"
  | "year"
  | "pages";

export interface BookReadingSummary {
  book_id: number;
  finished_count: number;
  abandoned_count: number;
  is_reading: boolean;
  is_abandoned: boolean;
  last_finished: string | null;
  avg_rating: number | null;
  current_page: number | null;
  current_pct: number | null;
  active_reading: Reading | null;
  latest_reading: Reading | null;
}

export interface BookWithSummary extends Book {
  summary: BookReadingSummary;
}

export function aggregateLibraryBooks(
  books: Book[],
  readings: Reading[]
): BookWithSummary[];

export function matchesBookSearch(book: Book, query: string): boolean;

export function filterAndSortLibraryBooks(
  books: BookWithSummary[],
  options: {
    mode: "library" | "want";
    filter: LibraryFilterType;
    search: string;
    sort: LibrarySortType;
    tag?: string | null;
  }
): BookWithSummary[];

export function booksOnList<T extends Book>(books: T[], mode: "library" | "want"): T[];

export function extractAllTags(books: Book[]): Array<{ tag: string; count: number }>;

export type SeriesPartStatus = "reading" | "finished" | "abandoned" | null;

export interface SeriesSummary<T> {
  name: string;
  books: T[];
  total: number;
  finished: number;
  reading: T | null;
  /** Nepřečtená kniha, která je na řadě. */
  next: T | null;
  /** Číslo dílu, který je na řadě, ale v knihovně chybí. */
  missing: number | null;
}

type WithSummary = Book & { summary?: BookReadingSummary };

export function seriesPartStatus(book: WithSummary): SeriesPartStatus;
export function summarizeSeries<T extends WithSummary>(books: T[]): SeriesSummary<T>;
export function listSeries<T extends WithSummary>(books: T[]): SeriesSummary<T>[];

export function getSeriesBooks<T extends Book>(allBooks: T[], book: T): T[];
