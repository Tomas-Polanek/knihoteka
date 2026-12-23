-- Dárek: věnování, které se příjemci ukáže po naskenování kartičky.
-- Skript jde spustit opakovaně, stávající data nemění.

create table if not exists public.gifts (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,  -- příjemce
  from_name  text check (length(from_name) between 1 and 80),
  to_name    text check (length(to_name) between 1 and 80),
  letter     text not null check (length(letter) between 1 and 4000),
  opened_at  timestamptz,                         -- null = ještě nerozbalený
  created_at timestamptz not null default now()
);

alter table public.gifts enable row level security;
revoke all on public.gifts from anon, authenticated;
grant select, insert on public.gifts to authenticated;
grant update (from_name, to_name, letter, opened_at) on public.gifts to authenticated;

-- Dárek zapisuje dárce přihlášený jako příjemce, proto stačí přístup k vlastnímu řádku.
drop policy if exists gifts_owner on public.gifts;
create policy gifts_owner on public.gifts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

notify pgrst, 'reload schema';
