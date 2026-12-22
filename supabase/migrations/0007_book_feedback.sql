-- Zpětná vazba ke Knihotéce (Nastavení → Zpětná vazba, na počítači i v postranním panelu).
-- Vlastní tabulka: Filmotéka má ve společném projektu svou `feedback` a vzkazy se nemají míchat.
-- Přihlášený pošle vzkaz a vidí jen své, správce vidí všechny. Upravit nejde, smazat smí autor nebo správce.
-- Skript jde spustit opakovaně.

create table if not exists public.book_feedback (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  do_differently text check (length(do_differently) between 1 and 4000),
  change_request text check (length(change_request) between 1 and 4000),
  rating         smallint check (rating between 1 and 5),
  page           text check (length(page) between 1 and 60),
  app_version    text check (length(app_version) between 1 and 20),
  user_agent     text check (length(user_agent) <= 400),
  created_at     timestamptz not null default now(),
  constraint book_feedback_not_empty check (do_differently is not null or change_request is not null)
);

create index if not exists book_feedback_created_at on public.book_feedback (created_at desc);

alter table public.book_feedback enable row level security;

revoke all on public.book_feedback from anon, authenticated;
grant select, insert, delete on public.book_feedback to authenticated;

drop policy if exists book_feedback_insert_own on public.book_feedback;
create policy book_feedback_insert_own on public.book_feedback
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists book_feedback_select on public.book_feedback;
create policy book_feedback_select on public.book_feedback
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists book_feedback_delete on public.book_feedback;
create policy book_feedback_delete on public.book_feedback
  for delete to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

notify pgrst, 'reload schema';
