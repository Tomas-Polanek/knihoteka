import { Book, Reading } from "./models";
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
