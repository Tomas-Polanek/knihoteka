import { Book, BookQuote, Reading, ReadingGoal } from "./models";
import { fetchAllRows } from "./fetchAllRows.mjs";
import { requireSession, supabase } from "./supabase";

/** Načte celou knihovnu uživatele včetně čtení, i když má přes 1 000 záznamů. */
export async function loadLibraryRows(
  uid: string
): Promise<{ books: Book[]; readings: Reading[] }> {
  await requireSession();
  const [books, readings] = await Promise.all([
    fetchAllRows<Book>((from, to) =>
      supabase
        .from("books")
        .select("*", { count: "exact" })
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
    fetchAllRows<Reading>((from, to) =>
      supabase
        .from("readings")
        .select("*", { count: "exact" })
        .eq("user_id", uid)
        .order("finished_on", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
  ]);
  return { books, readings };
}

/** Knihovna včetně citátů a cílů, pro zálohu a obnovu. */
export async function loadBackupRows(uid: string) {
  const [library, quotes, goals] = await Promise.all([
    loadLibraryRows(uid),
    fetchAllRows<BookQuote>((from, to) =>
      supabase
        .from("book_quotes")
        .select("*", { count: "exact" })
        .eq("user_id", uid)
        .order("id")
        .range(from, to)
    ),
    loadGoals(uid),
  ]);
  return { ...library, quotes, goals };
}

export async function loadGoals(uid: string): Promise<ReadingGoal[]> {
  await requireSession();
  const { data, error } = await supabase
    .from("reading_goals")
    .select("*")
    .eq("user_id", uid)
    .order("year");
  if (error) throw error;
  return data as ReadingGoal[];
}
