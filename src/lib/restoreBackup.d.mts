import type { Book, Reading } from "./models";
import type { SaveBooksItem } from "./saveBooks";

export const MAX_BACKUP_BYTES: number;

export interface Backup {
  username: string | null;
  exportedAt: string | null;
  books: Book[];
  readings: Reading[];
  maybeTruncated: boolean;
}

export interface RestorePlan {
  items: { title: string; item: SaveBooksItem }[];
  newBooks: number;
  newReadings: number;
  existingBooks: number;
  skipped: string[];
  orphans: number;
}

export interface RestoreResult {
  books: number;
  readings: number;
  problems: { title: string; error: string }[];
  /** Důvod, proč se obnova zastavila uprostřed. */
  stopped: string | null;
}

export function parseBackup(text: string): Backup;
export function planRestore(
  backup: Pick<Backup, "books" | "readings">,
  library: { books: Book[]; readings: Reading[] }
): RestorePlan;
export function runRestore(
  items: RestorePlan["items"],
  save: (items: SaveBooksItem[]) => Promise<{ error: unknown }>,
  onProgress?: (done: number) => void
): Promise<RestoreResult>;
