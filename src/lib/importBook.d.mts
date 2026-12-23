import type { ImportedBookItem } from "@/lib/kindleImport.mjs";
import type { AggregatedBookCandidate } from "@/types/prototype";
import type { NormalizedReadingPayload } from "./readingLogic.mjs";
import type { BookFormat, DatePrecision, QuoteInput } from "./models";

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
  save: (
    book: Record<string, unknown>,
    readings: NormalizedReadingPayload[],
    quotes: QuoteInput[]
  ) => PromiseLike<{ error: unknown }>;
}

export interface ImportResult {
  outcome: "imported" | "duplicate" | "failed";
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
