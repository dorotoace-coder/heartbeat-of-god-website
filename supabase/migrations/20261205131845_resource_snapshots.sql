-- Small private diagnostic samples. No query text, identities or secrets.
create table site_care_private.resource_snapshots (
  sampled_at timestamptz primary key default now(),
  stats_started_at timestamptz,
  database_bytes bigint not null,
  io_reads bigint not null,
  io_writes bigint not null,
  read_blocks bigint not null,
  hit_blocks bigint not null,
  temp_bytes bigint not null,
  deadlocks bigint not null,
  connections integer not null,
  active_connections integer not null
);
alter table site_care_private.resource_snapshots enable row level security;
revoke all on site_care_private.resource_snapshots from public, anon, authenticated;

create function site_care_private.capture_resource_snapshot() returns void
language plpgsql security definer set search_path='' as $$
begin
  insert into site_care_private.resource_snapshots
    (stats_started_at,database_bytes,io_reads,io_writes,read_blocks,hit_blocks,temp_bytes,deadlocks,connections,active_connections)
  select pg_catalog.pg_postmaster_start_time(),
    pg_catalog.pg_database_size(pg_catalog.current_database()),
    (select coalesce(sum(reads),0) from pg_catalog.pg_stat_io),
    (select coalesce(sum(writes),0) from pg_catalog.pg_stat_io),blks_read,blks_hit,temp_bytes,deadlocks,
    (select count(*) from pg_catalog.pg_stat_activity),
    (select count(*) from pg_catalog.pg_stat_activity where state='active')
  from pg_catalog.pg_stat_database where datname=pg_catalog.current_database()
  on conflict (sampled_at) do nothing;
  delete from site_care_private.resource_snapshots where sampled_at<now()-interval '7 days';
end;
$$;
revoke all on function site_care_private.capture_resource_snapshot() from public,anon,authenticated;
-- Scheduling/activation is an explicitly reviewed production operation.
