declare module "@/lib/kindleImport.mjs" {
  export const MAX_IMPORT_FILE_BYTES: number;
  export const MAX_QUOTES: number;

  export type ImportFormat =
    | "goodreads-csv"
    | "kindle-clippings"
    | "amazon-kindle-csv"
    | "unknown";

  export interface ImportedBookItem {
    id: string;
    title: string;
    authors: string[];
    isbn13: string | null;
    publisher: string | null;
    publishYear: number | null;
    pages: number | null;
    status: "reading" | "finished" | "abandoned" | "none";
    wantToRead: boolean;
    startedOn: string | null;
    finishedOn: string | null;
    rating: number | null;
    note: string | null;
    /** false = ze souboru nejde poznat, jestli je kniha dočtená */
    statusKnown: boolean;
    quoteCount?: number;
    /** null = soubor formát neuvádí */
    format: "print" | "ebook" | "audio" | null;
    place: string | null;
    isDuplicate?: boolean;
  }

  export function validateImportFile(file: { name?: string; size?: number } | null): {
    ok: boolean;
    error?: string;
  };

  export function parseImportText(
    text: string,
    fileName?: string
  ): { format: ImportFormat; items: ImportedBookItem[] };

  export function markDuplicateImportItems(
    items: ImportedBookItem[],
    existingBooks: Array<{ title: string; authors?: string[]; isbn13?: string | null }>
  ): ImportedBookItem[];
}
