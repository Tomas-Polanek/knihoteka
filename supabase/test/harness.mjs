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
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;

    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text not null,
      owner uuid,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      public boolean not null default false,
      avif_autodetection boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text,
      owner uuid default auth.uid(),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      last_accessed_at timestamptz not null default now(),
      metadata jsonb,
      unique (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[]
      language sql immutable
      as $$
        select case
          when name is null or btrim(name) = '' then '{}'::text[]
          else (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
        end
      $$;
    grant usage on schema storage to anon, authenticated;
    grant select on storage.buckets to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    grant execute on function storage.foldername(text) to anon, authenticated;
  `);
  for (let i = 0; i < userIds.length; i++) {
    const id = userIds[i];
    await db.query(
      'insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [id, `user${i + 1}@users.knihoteka.app`, JSON.stringify({ username: `user${i + 1}` })]
    );
  }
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

  /** Volání RPC save_books tak, jak ho vrací supabase-js. */
  async function saveBooks(uid, items) {
    try {
      const res = await as('authenticated', uid, () =>
        db.query('select public.save_books($1::jsonb) as ids', [JSON.stringify(items)])
      );
      return { data: res.rows[0].ids, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }
  return { db, as, saveBooks };
}
