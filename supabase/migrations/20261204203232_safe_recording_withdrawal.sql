begin;
create or replace function public.check_sermon_video() returns trigger language plpgsql security invoker set search_path='' as $$
declare key text;
begin
 -- Withdrawing must work even for legacy links that now fail duplicate/URL checks.
 -- The existing UPDATE policy still requires pastoral access to a published row.
 if tg_op='UPDATE' and old.publication_status='published' and new.publication_status='draft'
 and new.youtube_url is not distinct from old.youtube_url
 and new.video_url is not distinct from old.video_url then return new; end if;
 key=public.media_video_key(coalesce(nullif(trim(new.youtube_url),''),new.video_url));
 if new.publication_status='published' and key is null then raise exception 'Add a video link before publishing' using errcode='22023'; end if;
 if coalesce(new.youtube_url,new.video_url,'')<>'' and coalesce(nullif(new.youtube_url,''),new.video_url) !~ '^https://' then raise exception 'Use an HTTPS video link' using errcode='22023'; end if;
 if key is not null then
 perform pg_advisory_xact_lock(hashtextextended(key,0));
 if exists(select 1 from public.sermons s where s.id<>new.id and public.media_video_key(coalesce(nullif(trim(s.youtube_url),''),s.video_url))=key) then
 raise exception 'This video link is already in the library' using errcode='23505'; end if;
 end if;
 return new;
end$$;
commit;
