import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../next.config.mjs';

test('bezpečnostní hlavičky platí pro všechny cesty a sw.js se dál necachuje', async () => {
  const rules = await config.headers();
  const all = Object.fromEntries(rules.find((r) => r.source === '/(.*)').headers.map((h) => [h.key, h.value]));
  assert.deepEqual(all, {
    'Content-Security-Policy': "frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  });
  assert.match(rules.find((r) => r.source === '/sw.js').headers[0].value, /no-store/);
});

test('optimalizace obrázků je vypnutá', () => {
  assert.deepEqual(config.images, { unoptimized: true });
});
