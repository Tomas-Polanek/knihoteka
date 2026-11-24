import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/**
 * Čistá in-memory DB (PGlite) se zástupnými částmi Supabase (role, auth.users, auth.uid()),
 * vytvořenými uživateli a aplikovanými migracemi. Stejný přístup jako filmoteka/supabase/test,
 * napsaný znovu pro schéma Knihotéky.
 */
export async function setup(userIds) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, created_at timestamptz not null default now());
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  for (const id of userIds) await db.query('insert into auth.users (id) values ($1)', [id]);
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  }

  /** Spustí fn jako role/uživatel Supabase; poté vždy vrátí superuživatele. */
  async function as(role, uid, fn) {
    await db.exec(`set role ${role}`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
    try {
      return await fn();
    } finally {
      await db.exec('reset role');
    }
  }
  return { db, as };
}
