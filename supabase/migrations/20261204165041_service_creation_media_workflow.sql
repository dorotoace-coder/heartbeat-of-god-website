begin;

-- Service creation is separate from report correction or deletion.
create function public.can_add_pulse_service() returns boolean language sql stable security invoker set search_path='' as $$
 select auth.uid() is not null and (
 exists(select 1 from public.service_attendance_access where user_id=auth.uid() and (can_submit or can_schedule))
 or exists(select 1 from public.treasury_portal_access where user_id=auth.uid() and office in ('pastor','treasury_leader'))
 or coalesce(public.can_use_media_vault(),false))
$$;
revoke all on function public.can_add_pulse_service() from public,anon;
grant execute on function public.can_add_pulse_service() to authenticated;
create policy calendar_creator_insert on public.pulse_services for insert to authenticated with check((select public.can_add_pulse_service()));
create policy media_service_read on public.pulse_services for select to authenticated using((select public.can_use_media_vault()));
create function public.add_pulse_service(p_title text,p_date date,p_time time) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare saved public.pulse_services; created boolean;
begin
 if not public.can_add_pulse_service() then raise exception 'Calendar creation access required' using errcode='42501'; end if;
 if p_title is null or length(trim(p_title)) not between 1 and 100 or p_date is null or p_time is null
 or p_time>=time '24:00' or extract(second from p_time)<>0 then raise exception 'Enter a service name, date and whole-minute time' using errcode='22023'; end if;
 insert into public.pulse_services(title,service_date,service_time) values(trim(p_title),p_date,p_time)
 on conflict(service_date,service_time) do nothing returning * into saved;
 created=found;
 if not created then select * into saved from public.pulse_services where service_date=p_date and service_time=p_time; end if;
 return jsonb_build_object('service',to_jsonb(saved),'existing',not created);
end$$;
revoke all on function public.add_pulse_service(text,date,time) from public,anon;
grant execute on function public.add_pulse_service(text,date,time) to authenticated;

-- Keep the existing occurrence materialisation and past-date reporting boundary.
create or replace function public.shared_service_choices()
returns table(id uuid,title text,service_date date,service_time time,recorded boolean)
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not (
 exists(select 1 from public.service_attendance_access where user_id=auth.uid())
 or exists(select 1 from public.treasury_portal_access where user_id=auth.uid())
 or coalesce(public.can_use_media_vault(),false)) then raise exception 'Service access required' using errcode='42501'; end if;
 insert into public.pulse_services(title,service_date,service_time)
 select w.title,w.service_date,w.service_time from attendance_private.weekly_services() w
 on conflict on constraint pulse_services_service_date_service_time_key do nothing;
 return query select s.id,s.title,s.service_date,s.service_time,
 case when exists(select 1 from public.service_attendance_access where user_id=auth.uid())
 then exists(select 1 from public.service_attendance a where (a.service_date,a.service_time)=(s.service_date,s.service_time)) else false end
 from public.pulse_services s where s.service_date<=(now() at time zone 'Africa/Lagos')::date
 order by s.service_date desc,s.service_time desc limit 90;
end$$;

alter table public.sermons add column publication_status text not null default 'published' check(publication_status in ('draft','published'));
alter table public.sermons alter column publication_status set default 'draft';
alter table public.sermons add column pulse_service_id uuid references public.pulse_services(id);
drop policy "Public read access for sermons" on public.sermons;
create policy "Published sermons read" on public.sermons for select using(publication_status='published');
create policy "Media staff read drafts" on public.sermons for select to authenticated using((select public.can_use_media_vault()));
grant insert(title,preacher,date_preached,duration,thumbnail_url,youtube_url,video_url,category,description,publication_status,pulse_service_id),
 update(title,preacher,date_preached,duration,thumbnail_url,youtube_url,video_url,category,description,publication_status,pulse_service_id) on public.sermons to authenticated;
create policy media_sermon_insert on public.sermons for insert to authenticated with check(
 (select public.can_use_media_vault()) and (publication_status='draft' or (select public.hbg_has_staff_role(array['owner','pastor']))));
create policy media_sermon_update on public.sermons for update to authenticated using(
 (select public.can_use_media_vault()) and (publication_status='draft' or (select public.hbg_has_staff_role(array['owner','pastor']))))
 with check((select public.can_use_media_vault()) and (publication_status='draft' or (select public.hbg_has_staff_role(array['owner','pastor']))));

create function public.media_video_key(url text) returns text language sql immutable set search_path='' as $$
 select case when trim(coalesce(url,''))='' then null else coalesce(
 'youtube:'||substring(url from '(?:youtu\.be/|youtube\.com/(?:watch\?(?:[^#]*&)?v=|embed/|shorts/|live/))([A-Za-z0-9_-]{11})'),split_part(trim(url),'#',1)) end
$$;
create function public.check_sermon_video() returns trigger language plpgsql security invoker set search_path='' as $$
declare key text;
begin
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
create trigger sermon_video_check before insert or update of youtube_url,video_url,publication_status on public.sermons for each row execute function public.check_sermon_video();
create table public.media_service_links (
 asset_path text primary key,
 pulse_service_id uuid not null references public.pulse_services(id)
);
alter table public.media_service_links enable row level security;
grant select,insert,update on public.media_service_links to authenticated;
create policy media_service_link_read on public.media_service_links for select to authenticated using((select public.can_use_media_vault()));
create policy media_service_link_insert on public.media_service_links for insert to authenticated with check(
 (select public.can_use_media_vault()) and (
 exists(select 1 from storage.objects where bucket_id='staff-media-vault' and name=asset_path)
 or exists(select 1 from public.media_asset_reviews r where r.asset_path=media_service_links.asset_path)));
create policy media_service_link_update on public.media_service_links for update to authenticated using((select public.can_use_media_vault())) with check((select public.can_use_media_vault()) and (
 exists(select 1 from storage.objects where bucket_id='staff-media-vault' and name=asset_path)
 or exists(select 1 from public.media_asset_reviews r where r.asset_path=media_service_links.asset_path)));
commit;
