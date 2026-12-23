-- Citáty a poznámky ke knihám a roční čtenářský cíl.
-- Skript jde spustit opakovaně, stávající data nemění.

create table if not exists public.book_quotes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid(),
  book_id    bigint not null,
  kind       text not null default 'quote' check (kind in ('quote', 'note')),
  text       text not null check (length(text) between 1 and 10000),
  page       int check (page >= 0),
  location   int check (location >= 0),          -- pozice v Kindle, když kniha nemá strany
  created_at timestamptz not null default now(),
  -- jen ke knize téhož uživatele, stejně jako u readings
  constraint book_quotes_book_fk foreign key (book_id, user_id)
    references public.books (id, user_id) on delete cascade
);

-- Opakovaný import z Kindle ani obnova ze zálohy výpisky nezdvojí.
create unique index if not exists book_quotes_text_uq on public.book_quotes (book_id, kind, md5(text));
create index if not exists book_quotes_user_idx on public.book_quotes (user_id);

alter table public.book_quotes enable row level security;
revoke all on public.book_quotes from anon, authenticated;
grant select, insert, delete on public.book_quotes to authenticated;
grant update (kind, text, page, location) on public.book_quotes to authenticated;

drop policy if exists book_quotes_owner on public.book_quotes;
create policy book_quotes_owner on public.book_quotes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.reading_goals (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year    smallint not null check (year between 2000 and 2100),
  target  smallint not null check (target between 1 and 1000),
  primary key (user_id, year)
);

alter table public.reading_goals enable row level security;
revoke all on public.reading_goals from anon, authenticated;
grant select, insert, update, delete on public.reading_goals to authenticated;

drop policy if exists reading_goals_owner on public.reading_goals;
create policy reading_goals_owner on public.reading_goals for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- save_books z 0006, nově umí i "quotes": [{ "kind", "text", "page", "location" }].
-- items: [{ "book": {…} | "book_id": 1, "readings": [{…}], "quotes": [{…}], "clear_want_to_read": true }]
-- Uloží se všechno, nebo nic. Vrací ID knih ve stejném pořadí.
-- Security invoker: platí RLS a user_id vždy doplní databáze, hodnota ze vstupu se nepoužije.
-- Nový sloupec v books, readings nebo book_quotes je potřeba doplnit i sem.
create or replace function public.save_books(items jsonb) returns bigint[]
language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb;
  b public.books;
  target bigint;
  ids bigint[] := '{}';
begin
  for item in select value from jsonb_array_elements(items) loop
    if item ? 'book' then
      b := jsonb_populate_record(null::public.books, item->'book');
      insert into public.books (
        source, ol_work_key, ol_edition_key, isbn13, cnb, title, authors, translator, publisher,
        publish_year, pages, language, format, genres, tags, description, cover_url, series,
        series_index, want_to_read, note, created_at
      ) values (
        coalesce(b.source, 'manual'), b.ol_work_key, b.ol_edition_key, b.isbn13, b.cnb, b.title,
        coalesce(b.authors, '{}'), b.translator, b.publisher, b.publish_year, b.pages, b.language,
        coalesce(b.format, 'print'), coalesce(b.genres, '{}'), coalesce(b.tags, '{}'), b.description,
        b.cover_url, b.series, b.series_index, coalesce(b.want_to_read, false), b.note,
        coalesce(b.created_at, now())
      ) returning id into target;
    else
      target := (item->>'book_id')::bigint;
      if (item->>'clear_want_to_read')::boolean then
        update public.books set want_to_read = false where id = target;
      end if;
    end if;

    insert into public.readings (
      book_id, status, started_on, finished_on, date_precision, progress_pages, progress_pct,
      place, rating, note, created_at
    )
    select
      target, coalesce(r.status, 'reading'), r.started_on, r.finished_on,
      coalesce(r.date_precision, 'day'), r.progress_pages, r.progress_pct, r.place, r.rating, r.note,
      coalesce(r.created_at, now())
    from jsonb_populate_recordset(null::public.readings, coalesce(item->'readings', '[]')) r;

    insert into public.book_quotes (book_id, kind, text, page, location, created_at)
    select target, coalesce(q.kind, 'quote'), q.text, q.page, q.location, coalesce(q.created_at, now())
    from jsonb_populate_recordset(null::public.book_quotes, coalesce(item->'quotes', '[]')) q
    on conflict do nothing;

    ids := ids || target;
  end loop;
  return ids;
end;
$$;

revoke all on function public.save_books(jsonb) from public, anon;
grant execute on function public.save_books(jsonb) to authenticated;

notify pgrst, 'reload schema';
