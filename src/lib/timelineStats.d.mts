import type { Book, Reading } from "./models";

export interface TimelineItem {
  book: Book;
  reading: Reading;
}

export interface YearStats {
  year: number | null;
  finishedCount: number;
  uniqueBooksCount: number;
  totalPages: number;
  booksWithPagesCount: number;
  averageRating: number | null;
  ratedCount: number;
}

export interface TimelineMonthGroup {
  key: string;
  kind: "month" | "yearOnly";
  year: number;
  month: number | null;
  label: string;
  items: TimelineItem[];
}

export interface TimelineYearGroup {
  year: number;
  label: string;
  finishedCount: number;
  groups: TimelineMonthGroup[];
}

export interface MonthCalendarPartition {
  byDay: Record<string, TimelineItem[]>;
  monthOnly: TimelineItem[];
}

export interface ExtendedYearStats {
  monthlyCounts: number[];
  topAuthors: Array<{ name: string; count: number }>;
  topGenres: Array<{ name: string; count: number }>;
  longestBook: { id: number; title: string; pages: number } | null;
  shortestBook: { id: number; title: string; pages: number } | null;
  avgPagesPerDay: number | null;
}

export function buildTimelineItems(books: Book[], readings: Reading[]): TimelineItem[];
export function getAvailableYears(items: TimelineItem[]): number[];
export function computeYearStats(items: TimelineItem[], year?: number | null): YearStats;
export function computeExtendedYearStats(
  items: TimelineItem[],
  year?: number | null
): ExtendedYearStats;
export function prepositionZ(n: number): "z" | "ze";
export function yearStatsLabels(
  stats: YearStats,
  periodLabel: string
): { finished: string; pages: string; rating: string };
export function groupTimelineByYearAndMonth(items: TimelineItem[]): TimelineYearGroup[];
export function partitionMonthCalendarItems(
  items: TimelineItem[],
  year: number,
  month1Based: number
): MonthCalendarPartition;
