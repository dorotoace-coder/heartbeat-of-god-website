-- One aggregate metadata row only. No application tables or migration bodies.
select json_build_object(
  'entries',count(*), 'names',count(distinct name), 'versions',count(distinct version),
  'already_present',count(*) filter (where version='20261214222135' or name='private_access_baseline'),
  'fingerprint',encode(sha256(convert_to(string_agg(version||'_'||name, chr(10) order by version),'UTF8')),'hex')
) as snapshot
from supabase_migrations.schema_migrations;
