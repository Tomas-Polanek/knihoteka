import test from "node:test";
import assert from "node:assert/strict";
import { errorText, NETWORK_ERROR_TEXT } from "./errorText.mjs";
import { mapReadingDbError } from "./readingLogic.mjs";

test("výpadek sítě se hlásí česky, ať ho hodí fetch nebo supabase-js", () => {
  const fromSupabase = { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" };
  assert.equal(errorText(new TypeError("Failed to fetch"), "x"), NETWORK_ERROR_TEXT);
  assert.equal(errorText(new TypeError("Load failed"), "x"), NETWORK_ERROR_TEXT);
  assert.equal(errorText(fromSupabase, "x"), NETWORK_ERROR_TEXT);
  assert.equal(mapReadingDbError(fromSupabase), NETWORK_ERROR_TEXT);
  assert.equal(mapReadingDbError(new TypeError("Failed to fetch")), NETWORK_ERROR_TEXT);
});

test("chyba databáze dostane český text s kódem, vlastní hláška zůstane", () => {
  const db = { message: "permission denied for table books", code: "42501" };
  assert.equal(errorText(db, "Knihu se nepodařilo uložit."), "Knihu se nepodařilo uložit. (42501)");
  assert.equal(errorText(new Error("Nejsi přihlášen."), "x"), "Nejsi přihlášen.");
  assert.equal(errorText(null, "Knihu se nepodařilo uložit."), "Knihu se nepodařilo uložit.");
});
