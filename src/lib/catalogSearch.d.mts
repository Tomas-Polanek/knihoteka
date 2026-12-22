import type { AggregatedBookCandidate } from "@/types/prototype";

export interface CatalogSearchResult {
  mode: "isbn" | "search";
  results: AggregatedBookCandidate[];
  errors: Record<string, string>;
}

export function createCatalogSearch(deps: {
  knihovny: unknown;
  fetchServer: (query: string, limit: number) => Promise<unknown>;
}): (query: string, limit: number) => Promise<CatalogSearchResult>;
