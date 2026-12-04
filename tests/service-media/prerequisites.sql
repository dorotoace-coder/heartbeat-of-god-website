alter table public.sermons alter column id set default gen_random_uuid();
-- Minimal legacy sermon/review schema; no real records or storage files.
alter table public.sermons add column preacher text, add column date_preached date,
 add column duration text,add column thumbnail_url text,add column youtube_url text,
 add column video_url text,add column category text,add column description text;
grant select on public.sermons to anon;
create table public.media_asset_reviews(asset_path text primary key);
grant select on public.media_asset_reviews to authenticated;
create function public.can_use_media_vault() returns boolean language sql stable security invoker set search_path='' as $$select coalesce(public.staff_workspace() in ('media','pastor'),false)$$;
revoke all on function public.can_use_media_vault() from public,anon;
grant execute on function public.can_use_media_vault() to authenticated;
create policy fixture_media_objects_read on storage.objects for select to authenticated using(bucket_id='staff-media-vault' and (select public.can_use_media_vault()));
