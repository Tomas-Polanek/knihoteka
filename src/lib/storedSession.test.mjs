import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { readStoredUser, readStoredUserId } from "./storedSession.mjs";

const KEY = "sb-test-auth-token";

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function expiredSession() {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) - 3600;
  return JSON.stringify({
    access_token: `${enc({ alg: "HS256", typ: "JWT" })}.${enc({ sub: "u1", exp })}.x`,
    refresh_token: "r",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: { id: "u1", aud: "authenticated" },
  });
}

test("readStoredUserId najde uživatele i s vypršeným tokenem a snese poškozená data", () => {
  assert.equal(readStoredUserId(memoryStorage({ [KEY]: expiredSession() }), KEY), "u1");
  assert.equal(readStoredUserId(memoryStorage(), KEY), null);
  assert.equal(readStoredUserId(null, KEY), null);
  for (const bad of ["{", "null", "[]", '{"user":{"id":"u1"}}', '{"refresh_token":"r"}']) {
    assert.equal(readStoredUserId(memoryStorage({ [KEY]: bad }), KEY), null, bad);
  }
});

test("odmítnutý refresh token přihlášení smaže, takže uživatel zůstane odhlášený", async () => {
  const storage = memoryStorage({ [KEY]: expiredSession() });
  const client = createClient("https://test.invalid", "k", {
    auth: { storage, storageKey: KEY, persistSession: true, autoRefreshToken: false },
    global: {
      fetch: async () =>
        new Response(JSON.stringify({ code: "refresh_token_not_found", message: "Invalid" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        }),
    },
  });
  const { data } = await client.auth.getSession();
  assert.equal(data.session, null);
  assert.equal(readStoredUserId(storage, KEY), null);
});

test("readStoredUser vrátí i e-mail malými písmeny, bez něj prázdný", () => {
  const stored = (user) => memoryStorage({ [KEY]: JSON.stringify({ refresh_token: "r", user }) });
  assert.deepEqual(readStoredUser(stored({ id: "u1", email: "Jana@X.cz" }), KEY), { id: "u1", email: "jana@x.cz" });
  assert.deepEqual(readStoredUser(stored({ id: "u1" }), KEY), { id: "u1", email: "" });
  assert.equal(readStoredUser(stored({ email: "jana@x.cz" }), KEY), null);
});
