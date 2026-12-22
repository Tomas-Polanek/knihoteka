import type { ImportedBookItem } from "@/lib/kindleImport.mjs";
import type { AggregatedBookCandidate } from "@/types/prototype";
import type { NormalizedReadingPayload } from "./readingLogic.mjs";
import type { BookFormat, DatePrecision } from "./models";

export interface ReadingPlanOptions {
  unknownAs?: "none" | "finished";
  undatedYear?: number | null;
}

export interface ImportOptions extends ReadingPlanOptions {
  enrich: boolean;
  defaultFormat: BookFormat;
}

export interface ImportDb {
  search: (query: string) => Promise<AggregatedBookCandidate[]>;
  insertBook: (
    book: Record<string, unknown>
  ) => PromiseLike<{ data: { id: number } | null; error: unknown }>;
  insertReading: (reading: NormalizedReadingPayload) => PromiseLike<{ error: unknown }>;
  deleteBook: (id: number) => PromiseLike<{ error: unknown }>;
}

export interface ImportResult {
  outcome: "imported" | "duplicate" | "partial" | "failed";
  enriched: boolean;
  error?: string;
}

export function planReading(
  item: ImportedBookItem,
  options?: ReadingPlanOptions
): {
  status: "reading" | "finished";
  started_on: string | null;
  finished_on: string | null;
  date_precision: DatePrecision;
} | null;

export function importBook(
  item: ImportedBookItem,
  options: ImportOptions,
  db: ImportDb
): Promise<ImportResult>;
