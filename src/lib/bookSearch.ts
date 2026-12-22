import { supabase } from "./supabase";
import type { AggregatedBookCandidate } from "@/types/prototype";

export type BookSearchCandidate = AggregatedBookCandidate;

export interface BookSearchResponse {
  mode: "isbn" | "search";
  query?: string;
  isbn13?: string;
  results: BookSearchCandidate[];
  errors: Record<string, string>;
}

export async function searchBooksApi(
  query: string,
  limit = 8
): Promise<BookSearchResponse> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Nejsi přihlášen.");
  }

  // Import a výběr obálky skládají dotaz z názvu a autora; dlouhý podtitul nesmí narazit na limit serveru.
  const params = new URLSearchParams({ q: query.trim().slice(0, 200), limit: String(limit) });
  const res = await fetch(`/api/books?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      Accept: "application/json",
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Chyba vyhledávání (${res.status})`);
  }
  return data as BookSearchResponse;
}
