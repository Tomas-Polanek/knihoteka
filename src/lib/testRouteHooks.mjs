// Jen pro testy: umožní node --test načíst route.ts přímo (alias @/ a next/server bez přípony).
import { registerHooks } from 'node:module';

const src = new URL('../', import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') return nextResolve('next/server.js', context);
    if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, src).href, context);
    return nextResolve(specifier, context);
  },
});
