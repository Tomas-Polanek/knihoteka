import type { DatePrecision, Reading, ReadingStatus } from "./models";

export const CZECH_MONTHS_STANDALONE: string[];
export const CZECH_MONTHS_GENITIVE: string[];

export interface ReadingInput {
  book_id: number;
  status: ReadingStatus;
  started_on?: string | null;
  finished_on?: string | null;
  date_precision?: DatePrecision | null;
  progress_pages?: number | string | null;
  progress_pct?: number | string | null;
  place?: string | null;
  rating?: number | null;
  note?: string | null;
}

export interface NormalizeReadingOptions {
  bookPages?: number | null;
  hasOtherActiveReading?: boolean;
  todayIso?: string;
}

export interface NormalizedReadingPayload {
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
}

export type NormalizeReadingResult =
  | { ok: true; payload: NormalizedReadingPayload }
  | { ok: false; error: string };

export interface BookReadingStats {
  finishedCount: number;
  abandonedCount: number;
  activeReading: Reading | null;
  firstFinished: { finished_on: string; date_precision: DatePrecision } | null;
  lastFinished: { finished_on: string; date_precision: DatePrecision } | null;
  avgRating: number | null;
}

export function isValidIsoDate(isoDate: unknown): isoDate is string;
export function formatMonthFromIso(isoDateOrMonth: string): string;
export function formatReadingDateCzech(
  isoDate: string | null | undefined,
  precision?: DatePrecision
): string;
export function buildDateForPrecision(
  precision: DatePrecision,
  options?: { dayIso?: string; year?: number; month?: number; todayIso?: string }
): string;
export function syncProgressFromPages(
  rawPages: number | string | null | undefined,
  totalPages: number | null | undefined
): { progress_pages: number | null; progress_pct: number | null | undefined };
export function syncProgressFromPct(
  rawPct: number | string | null | undefined,
  totalPages: number | null | undefined
): { progress_pages: number | null | undefined; progress_pct: number | null };
export function computeProgressPct(
  reading: Pick<Reading, "progress_pages" | "progress_pct">,
  totalPages: number | null | undefined
): number | null;
export function resolveHasStartedOn(options: {
  choice: boolean | null;
  editing: Pick<Reading, "started_on"> | null;
  status: ReadingStatus;
}): boolean;
export function normalizeReadingPayload(
  input: ReadingInput,
  options?: NormalizeReadingOptions
): NormalizeReadingResult;
export function shouldClearWantToRead(
  status: ReadingStatus,
  previousStatus: ReadingStatus | null
): boolean;
export function sortReadingsForDetail<T extends Reading>(readings: T[]): T[];
export function computeBookReadingStats(readings: Reading[]): BookReadingStats;
export function mapReadingDbError(error: unknown): string;

export interface ReadingProgress {
  progress_pages: number | null;
  progress_pct: number | null;
}

export function progressUnit(
  book: { format?: string; pages: number | null },
  progress: ReadingProgress
): "pages" | "pct";

export function bumpProgress(
  book: { format?: string; pages: number | null },
  progress: ReadingProgress,
  step: number
): ReadingProgress;
