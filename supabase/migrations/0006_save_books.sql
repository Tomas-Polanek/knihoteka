-- Knihotéka – uložení knihy a jejích čtení v jedné transakci (formuláře, import, obnova ze zálohy).
-- Migrace je idempotentní, stávající data nemění.

-- items: [{ "book": {…} | "book_id": 1, "readings": [{…}], "clear_want_to_read": true }]
-- Uloží se všechno, nebo nic. Vrací ID knih ve stejném pořadí.
-- Security invoker: platí RLS a user_id vždy doplní databáze, hodnota ze vstupu se nepoužije.
-- Nový sloupec v books nebo readings je potřeba doplnit i sem.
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

    ids := ids || target;
  end loop;
  return ids;
end;
$$;

revoke all on function public.save_books(jsonb) from public, anon;
grant execute on function public.save_books(jsonb) to authenticated;
