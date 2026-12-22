import type { Book, Reading } from "./models";

export type LibraryFilterType = "all" | "reading" | "finished" | "want" | "abandoned";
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

export function getSeriesBooks<T extends Book>(allBooks: T[], book: T): T[];
