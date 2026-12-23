import { supabase } from "./supabase";

export interface SaveBooksItem {
  /** Nová kniha, nebo `book_id` existující. */
  book?: object;
  book_id?: number;
  readings?: object[];
  /** Výpisky, které u knihy už jsou, databáze přeskočí. */
  quotes?: object[];
  clear_want_to_read?: boolean;
}

/** Uloží knihy i jejich čtení v jedné transakci: buď všechno, nebo nic. */
export async function saveBooks(items: SaveBooksItem[]): Promise<{ error: unknown }> {
  const { error } = await supabase.rpc("save_books", { items });
  return { error };
}
