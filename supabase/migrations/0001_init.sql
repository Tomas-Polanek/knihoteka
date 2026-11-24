-- Knihotéka – návrh DB schématu (Supabase/PostgreSQL), obdoba filmoteka/supabase/migrations.
-- Rozdíl oproti filmům: kniha se čte v čase (stav + začátek/konec + průběh), má vydání (ISBN)
-- a dílo (Work), může být v sérii a nemusí existovat v žádném externím katalogu (ruční zadání).

-- Uživatelská knihovna: jedno vydání knihy, metadata denormalizovaná jako ve filmoteka.viewings.
create table public.books (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source        text not null default 'manual' check (source in ('openlibrary', 'google', 'manual')),
  ol_work_key   text,                         -- např. OL11117272W (seskupení vydání téhož díla)
  ol_edition_key text,                        -- např. OL17228507M
  isbn13        text check (isbn13 ~ '^97[89][0-9]{10}$'),
  title         text not null check (length(trim(title)) > 0),
  authors       text[] not null default '{}',
  translator    text,
  publisher     text,
  publish_year  smallint check (publish_year between 1400 and 2100),
  pages         int check (pages > 0),
  language      text,                         -- ISO 639-2 (cze, slo, eng…)
  format        text not null default 'print' check (format in ('print', 'ebook', 'audio')),
  cover_url     text,
  series        text,
  series_index  numeric(6, 2),                -- 1, 2, 2.5 (novela mezi díly)
  want_to_read  boolean not null default false, -- „Chci číst“ (obdoba watchlistu)
  note          text,
  created_at    timestamptz not null default now(),
  unique (id, user_id)                        -- cíl složeného FK z readings
);

create unique index books_user_isbn_uq on public.books (user_id, isbn13) where isbn13 is not null;
create index books_user_work_idx on public.books (user_id, ol_work_key);

-- Čtení (opakovatelná událost, obdoba viewings). Datum s přesností den/měsíc/rok jako ve filmoteka.
create table public.readings (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid(),
  book_id        bigint not null,
  status         text not null default 'reading' check (status in ('reading', 'finished', 'abandoned')),
  started_on     date,
  finished_on    date,
  date_precision text not null default 'day' check (date_precision in ('day', 'month', 'year')),
  progress_pages int check (progress_pages >= 0),
  progress_pct   smallint check (progress_pct between 0 and 100), -- e-knihy/audioknihy
  place          text,                        -- „Kde/odkud“: knihovna, Kindle, Audiolibrix…
  rating         smallint check (rating between 1 and 10),
  note           text,
  created_at     timestamptz not null default now(),
  -- čtení smí odkazovat jen na knihu téhož uživatele (ochrana proti podvržení cizího book_id)
  foreign key (book_id, user_id) references public.books (id, user_id) on delete cascade,
  check (finished_on is null or started_on is null or finished_on >= started_on),
  check (status <> 'finished' or finished_on is not null)
);

create index readings_user_book_idx on public.readings (user_id, book_id);
-- nejvýše jedno rozečtené čtení na knihu
create unique index readings_one_active_uq on public.readings (book_id) where status = 'reading';

alter table public.books enable row level security;
alter table public.readings enable row level security;

create policy books_owner on public.books for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy readings_owner on public.readings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Přehled knihovny (obdoba pohledu titles): agregace čtení na knihu.
create view public.library with (security_invoker = true) as
select
  b.id as book_id,
  b.user_id,
  b.title,
  b.authors,
  b.cover_url,
  b.want_to_read,
  count(r.id) filter (where r.status = 'finished')            as finished_count,
  bool_or(r.status = 'reading')                               as is_reading,
  max(r.finished_on)                                          as last_finished,
  round(avg(r.rating), 1)                                     as avg_rating,
  max(r.progress_pages) filter (where r.status = 'reading')   as current_page,
  b.pages
from public.books b
left join public.readings r on r.book_id = b.id
group by b.id;

grant select on public.library to authenticated;
