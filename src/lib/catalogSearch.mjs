import { lookupBookMetadata } from '../../prototype/src/aggregate.mjs';

/**
 * Hledání ve všech katalozích najednou. Knihovny.cz se ptá prohlížeč, ostatní zdroje server
 * (`/api/books`), a výsledky se slučují až tady.
 * @param {{ knihovny: unknown; fetchServer: (query: string, limit: number) => Promise<any> }} deps
 */
export function createCatalogSearch({ knihovny, fetchServer }) {
  return async function searchCatalogs(query, limit) {
    // Všechny zdroje ze serveru přijdou jednou odpovědí.
    const responses = new Map();
    let serverError = null;
    const ask = (q) => {
      if (!responses.has(q)) {
        const response = fetchServer(q, limit);
        response.catch((e) => (serverError ??= e));
        responses.set(q, response);
      }
      return responses.get(q);
    };
    const fromServer = (name) => async (q) => {
      const { sources, errors } = await ask(q);
      if (errors?.[name]) throw new Error(errors[name]);
      return sources?.[name] ?? null;
    };
    const source = (name) => ({ search: fromServer(name), lookupIsbn: fromServer(name) });

    const res = await lookupBookMetadata(query, {
      knihovny,
      apple: source('apple'),
      google: source('google'),
      openLibrary: source('openLibrary'),
      hardcover: source('hardcover'),
      limit,
    });
    const results = res.mode === 'isbn' ? (res.book ? [res.book] : []) : res.results;
    // Bez výsledků je důležitější, proč selhal náš server (odhlášení, výpadek sítě).
    if (serverError && results.length === 0) throw serverError;
    return { mode: res.mode, results, errors: res.errors };
  };
}
