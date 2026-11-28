-- Knihotéka – bucket covers pro vlastní fotky obálek knih a RLS izolace podle user_id.
-- Migrace je idempotentní a bezpečná i pro hosted Supabase (pg_tables guard pro RLS).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'covers',
  'covers',
  true,
  2097152, -- 2 MiB (sladěno s MAX_COVER_UPLOAD_BYTES po klientské kompresi)
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if exists (
    select 1
    from pg_tables
    where schemaname = 'storage'
      and tablename = 'objects'
      and not rowsecurity
  ) then
    execute 'alter table storage.objects enable row level security';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'covers_select_own'
  ) then
    create policy covers_select_own on storage.objects
      for select to authenticated
      using (
        bucket_id = 'covers'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'covers_insert_own'
  ) then
    create policy covers_insert_own on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'covers'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'covers_update_own'
  ) then
    create policy covers_update_own on storage.objects
      for update to authenticated
      using (
        bucket_id = 'covers'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
      with check (
        bucket_id = 'covers'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'covers_delete_own'
  ) then
    create policy covers_delete_own on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'covers'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
end;
$$;
