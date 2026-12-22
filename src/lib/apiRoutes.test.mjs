import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server.js';
import './testRouteHooks.mjs';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.invalid';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-key';
process.env.CRON_SECRET = 'cron-test';
delete process.env.GOOGLE_BOOKS_API_KEY;

const keepalive = await import('../app/api/keepalive/route.ts');
const admin = await import('../app/api/admin/route.ts');
const books = await import('../app/api/books/route.ts');

const realFetch = globalThis.fetch;
const realError = console.error;
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

/** Nahradí síť; vrací seznam volaných adres. */
function mockFetch(respond) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    return respond(String(url), init);
  };
  return calls;
}

const get = (path, headers = {}) => new NextRequest(`http://localhost${path}`, { headers });
const cron = () => keepalive.GET(get('/api/keepalive', { authorization: 'Bearer cron-test' }));

test('keepalive: volá health() a při úspěchu vrátí 200', async () => {
  const calls = mockFetch(() => Response.json(true));
  const res = await cron();
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
  assert.deepEqual(calls, ['https://test.invalid/rest/v1/rpc/health']);
});

test('keepalive: selhání databáze je 502 bez textu chyby', async () => {
  console.error = () => {};
  for (const respond of [
    () => Response.json({ message: 'permission denied for table profiles' }, { status: 401 }),
    () => Response.json({ message: 'Could not find the function public.health' }, { status: 404 }),
    () => new Response('<html>Project paused</html>'),
    () => {
      throw new Error('getaddrinfo ENOTFOUND tajny-host');
    },
  ]) {
    mockFetch(respond);
    const res = await cron();
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.doesNotMatch(JSON.stringify(body), /permission|health|tajny-host|paused/);
  }
});

test('keepalive: bez správného CRON_SECRET na databázi nesáhne', async () => {
  const calls = mockFetch(() => Response.json(true));
  assert.equal((await keepalive.GET(get('/api/keepalive'))).status, 401);
  assert.equal(calls.length, 0);
});
