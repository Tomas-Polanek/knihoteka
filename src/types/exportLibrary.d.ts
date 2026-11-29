declare module "@/lib/exportLibrary.mjs" {
  export function buildJsonBackup(input: {
    books: unknown[];
    readings: unknown[];
    username?: string | null;
    exportedAt?: string;
  }): string;

  export function buildCsvExport(input: {
    books: unknown[];
    readings: unknown[];
  }): string;
}
