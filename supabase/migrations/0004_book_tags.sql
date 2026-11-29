-- Knihotéka – vlastní poličky / štítky u knih (v1.3.0).
-- Zcela nedestruktivní a idempotentní migrace.

alter table public.books
  add column if not exists tags text[] not null default '{}';

create index if not exists books_tags_gin_idx on public.books using gin (tags);
