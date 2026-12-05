reset role;
select site_care_private.capture_resource_snapshot();
do $$ begin
 if not exists(select 1 from site_care_private.resource_snapshots where database_bytes>0 and connections>0 and io_reads>=0) then raise exception 'missing resource sample'; end if;
 if has_table_privilege('anon','site_care_private.resource_snapshots','SELECT') or has_table_privilege('authenticated','site_care_private.resource_snapshots','SELECT') then raise exception 'snapshot exposed'; end if;
 if has_function_privilege('anon','site_care_private.capture_resource_snapshot()','EXECUTE') or has_function_privilege('authenticated','site_care_private.capture_resource_snapshot()','EXECUTE') then raise exception 'collector exposed'; end if;
end $$;
insert into site_care_private.resource_snapshots select now()-interval '8 days',stats_started_at,database_bytes,io_reads,io_writes,read_blocks,hit_blocks,temp_bytes,deadlocks,connections,active_connections from site_care_private.resource_snapshots limit 1;
select site_care_private.capture_resource_snapshot();
do $$ begin
 if exists(select 1 from site_care_private.resource_snapshots where sampled_at<now()-interval '7 days') then raise exception 'retention failed'; end if;
end $$;
