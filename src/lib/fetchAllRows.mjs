import { t } from "./i18n.mjs";

/** Výchozí strop Supabase na jednu odpověď. */
export const PAGE_SIZE = 1000;

/**
 * Načte všechny řádky po stránkách. Supabase delší výsledek bez chyby ořízne,
 * proto se počet porovnává s `count: "exact"` a neúplný výsledek skončí chybou.
 * Dotaz musí mít jednoznačné řazení (např. podle `id`).
 * @template T
 * @param {(from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }>} fetchPage
 * @returns {Promise<T[]>}
 */
export async function fetchAllRows(fetchPage) {
  /** @type {T[]} */
  const rows = [];
  for (;;) {
    const { data, error, count } = await fetchPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    if (typeof count !== "number") throw new Error(t(
      "Server nevrátil počet záznamů.",
      "The server didn’t return the number of records."
    ));
    rows.push(...(data ?? []));
    if (rows.length >= count) return rows;
    if (!data?.length) {
      throw new Error(t(
        "Nepodařilo se načíst všechny záznamy. Zkus to znovu.",
        "Couldn’t load all the records. Try again."
      ));
    }
  }
}
