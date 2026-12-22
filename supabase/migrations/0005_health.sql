-- Knihotéka – health() pro keep-alive cron Knihotéky i Filmotéky (společný Supabase projekt).
-- Migrace je idempotentní.

-- Security definer: anon na profiles nemá práva a mít nemá. Funkce čte skutečnou tabulku,
-- ale vrací vždy true, takže neprozradí ani to, jestli nějaké účty existují.
create or replace function public.health() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= 0 from (select 1 from public.profiles limit 1) p
$$;

revoke all on function public.health() from public, anon, authenticated;
grant execute on function public.health() to anon;
