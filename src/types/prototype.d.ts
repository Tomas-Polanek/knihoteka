export interface AggregatedBookCandidate {
  isbn13: string | null;
  cnb: string | null;
  title: string;
  authors: string[];
  byStatement: string | null;
  publishers: string[];
  publishYear: number | null;
  pages: number | null;
  languages: string[];
  subjects: string[];
  description: string | null;
  coverUrl: string | null;
  series: string | null;
  seriesIndex: number | null;
  workKey: string | null;
  editionKey: string | null;
  inconsistent: boolean;
  usedSources: Array<"knihovny" | "apple" | "google" | "openlibrary" | "hardcover">;
  urls: {
    knihovny: string | null;
    apple: string | null;
    google: string | null;
    openlibrary: string | null;
    hardcover: string | null;
  };
}

export interface LookupIsbnResponse {
  mode: "isbn";
  isbn13: string;
  book: AggregatedBookCandidate | null;
  sources: Record<string, unknown>;
  errors: Record<string, string>;
}

export interface LookupSearchResponse {
  mode: "search";
  query: string;
  results: AggregatedBookCandidate[];
  sources: Record<string, unknown>;
  errors: Record<string, string>;
}

export type LookupMetadataResponse = LookupIsbnResponse | LookupSearchResponse;

declare module "../../prototype/src/knihovny.mjs" {
  export function createKnihovnyClient(opts?: Record<string, unknown>): unknown;
}

declare module "../../prototype/src/google.mjs" {
  export function createGoogleBooksClient(opts?: { apiKey?: string; [k: string]: unknown }): unknown;
}

declare module "../../prototype/src/openlibrary.mjs" {
  export function createOpenLibraryClient(opts?: Record<string, unknown>): unknown;
}

declare module "../../prototype/src/hardcover.mjs" {
  export function createHardcoverClient(opts?: { token?: string; [k: string]: unknown }): unknown;
}

declare module "../../prototype/src/applebooks.mjs" {
  export function createAppleBooksClient(opts?: Record<string, unknown>): unknown;
}

declare module "../../prototype/src/aggregate.mjs" {
  export function lookupBookMetadata(
    queryOrIsbn: string,
    opts?: {
      knihovny?: unknown;
      apple?: unknown;
      google?: unknown;
      openLibrary?: unknown;
      hardcover?: unknown;
      limit?: number;
    }
  ): Promise<LookupMetadataResponse>;
}

declare module "../../prototype/src/isbn.mjs" {
  export function toIsbn13(input: string): string | null;
  export function normalizeIsbn(input: string): string;
}
