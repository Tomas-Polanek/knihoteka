import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllRows } from "./fetchAllRows.mjs";

/** Napodobí Supabase: server vrátí nejvýš `cap` řádků a zbytek bez chyby vynechá. */
function fakeTable(total, cap = 1000) {
  const all = Array.from({ length: total }, (_, id) => ({ id }));
  const calls = [];
  return {
    all,
    calls,
    page: async (from, to) => {
      calls.push([from, to]);
      return { data: all.slice(from, Math.min(to + 1, from + cap)), error: null, count: total };
    },
  };
}

test("fetchAllRows načte vše i nad 1 000 řádků a malou tabulku jedním dotazem", async () => {
  for (const [total, requests] of [[0, 1], [3, 1], [1000, 1], [1001, 2], [2500, 3]]) {
    const t = fakeTable(total);
    assert.deepEqual(await fetchAllRows(t.page), t.all);
    assert.equal(t.calls.length, requests, `počet dotazů pro ${total}`);
  }
});

test("fetchAllRows nic nevynechá, ani když má server nižší strop než stránka", async () => {
  const t = fakeTable(1234, 500);
  assert.deepEqual(await fetchAllRows(t.page), t.all);
});

test("fetchAllRows neúplný výsledek ani chybu nevydá za úspěch", async () => {
  await assert.rejects(
    fetchAllRows(async (from) => ({ data: from ? [] : [{ id: 1 }], error: null, count: 5 })),
    /všechny záznamy/
  );
  await assert.rejects(fetchAllRows(async () => ({ data: [], error: null, count: null })), /počet/);
  const dbError = new Error("výpadek");
  await assert.rejects(
    fetchAllRows(async (from) =>
      from ? { data: null, error: dbError, count: null } : { data: [{ id: 1 }], error: null, count: 2 }
    ),
    dbError
  );
});
