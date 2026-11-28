-- Knihotéka – podpora sdílených profilů (Filmotéka/Knihotéka) + sloupec book_places + rozšíření metadat knih.
-- Migrace je idempotentní: funguje jak na čisté DB, tak nad existujícím Supabase projektem Filmotéky.

-- 1. Rozšíření tabulky books o zdroj 'knihovny' a pole z živého ověření zdrojů (v0.2.0)
alter table public.books drop constraint if exists books_source_check;
alter table public.books
  add constraint books_source_check check (source in ('knihovny', 'openlibrary', 'google', 'manual'));

alter table public.books
  add column if not exists genres text[] not null default '{}',
  add column if not exists description text,
  add column if not exists cnb text;

-- 2. Profily uživatelů (pokud tabulka ještě neexistuje z Filmotéky) + oddělený sloupec book_places
create or replace function public.is_valid_username(candidate text) returns boolean
language sql immutable set search_path = '' as $$
  select candidate ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
$$;

create table if not exists public.profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  username    text not null unique check (public.is_valid_username(username)),
  role        text not null default 'user' check (role in ('admin', 'user')),
  places      text[],
  book_places text[],
  created_at  timestamptz not null default now()
);

alter table public.profiles
  add column if not exists book_places text[];

alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (places, book_places) on public.profiles to authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where user_id = (select auth.uid()) and role = 'admin')
$$;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select'
  ) then
    create policy profiles_select on public.profiles
      for select to authenticated
      using ((select auth.uid()) = user_id or (select public.is_admin()));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_update_own'
  ) then
    create policy profiles_update_own on public.profiles
      for update to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end;
$$;

create or replace function public.derive_username(meta jsonb, email text) returns text
language sql immutable set search_path = '' as $$
  select case
    when public.is_valid_username(lower(btrim(meta->>'username'))) then lower(btrim(meta->>'username'))
    else left(ltrim(regexp_replace(lower(split_part(coalesce(email, ''), '@', 1)), '[^a-z0-9._-]+', '', 'g'), '._-'), 32)
  end
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uname text := public.derive_username(new.raw_user_meta_data, new.email);
begin
  if not coalesce(public.is_valid_username(uname), false) then
    raise exception 'Neplatné uživatelské jméno.' using errcode = '23514';
  end if;
  insert into public.profiles (user_id, username) values (new.id, uname);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke execute on function public.derive_username(jsonb, text), public.handle_new_user()
  from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Doplnění profilů pro účty, které existovaly před migrací
do $$
declare
  u record;
  base text;
  candidate text;
  n int;
begin
  for u in
    select id, email, raw_user_meta_data, created_at from auth.users
    where id not in (select user_id from public.profiles)
    order by coalesce(public.is_valid_username(lower(btrim(raw_user_meta_data->>'username'))), false) desc, created_at, id
  loop
    base := coalesce(nullif(public.derive_username(u.raw_user_meta_data, u.email), ''), 'user');
    n := 0;
    loop
      candidate := case when n = 0 then base else left(base, 32 - length(n::text)) || n end;
      exit when public.is_valid_username(candidate)
        and not exists (select 1 from public.profiles where username = candidate);
      n := n + 1;
    end loop;
    insert into public.profiles (user_id, username, created_at) values (u.id, candidate, coalesce(u.created_at, now()));
  end loop;
end;
$$;
