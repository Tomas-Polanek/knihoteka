import { supabase } from "./supabase";
import { CatalogSearchResult, createCatalogSearch } from "./catalogSearch.mjs";
import { createKnihovnyClient } from "../../prototype/src/knihovny.mjs";
import type { AggregatedBookCandidate } from "@/types/prototype";

export type BookSearchCandidate = AggregatedBookCandidate;

async function fetchServer(query: string, limit: number): Promise<unknown> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Nejsi přihlášen.");
  }

  const params = new URLSearchParams({ q: query, limit: String(limit) });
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
  return data;
}

const searchCatalogs = createCatalogSearch({
  knihovny: createKnihovnyClient({ userAgent: null, timeoutMs: 10000 }),
  // Import a výběr obálky skládají dotaz z názvu a autora; dlouhý podtitul nesmí narazit na limit serveru.
  fetchServer: (query, limit) => fetchServer(query.slice(0, 200), limit),
});

export async function searchBooksApi(query: string, limit = 8): Promise<CatalogSearchResult> {
  return searchCatalogs(query.trim(), limit);
}
