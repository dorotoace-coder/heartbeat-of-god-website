#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="${PULSE_TEST_POSTGRES_CONTAINER:?Set a local disposable test container}"
db="preparation_test_$$"
trap 'docker exec "$container" dropdb -U postgres --if-exists "$db"' EXIT
docker exec "$container" createdb -U postgres "$db"
cat tests/preparation/bootstrap.sql supabase/migrations/*_service_preparation.sql | docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db"
if [[ "${PREPARATION_AUDIT_BASELINE:-0}" = 1 ]]; then
 cat tests/preparation/recovery-setup.sql tests/preparation/recovery-baseline.sql | docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db"
 exit 0
fi
cat supabase/migrations/*_preparation_recovery_audit.sql tests/preparation/security.sql tests/preparation/recovery-setup.sql tests/preparation/recovery.sql | docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db"
# Competing real transactions must not overwrite a more recent response.
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "insert into preparation_private.tasks(id,service_id,title,category,owner_id,due_at) values(md5('race')::uuid,md5('other-service')::uuid,'Fictional concurrent duty','people',md5('worker')::uuid,now()+interval '1 day');"
testdir=$(mktemp -d)
trap 'rm -rf "$testdir"; docker exec "$container" dropdb -U postgres --if-exists "$db"' EXIT
set +e
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "set role authenticated; select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);select public.preparation_command(md5('race-a')::uuid,'respond',md5('other-service')::uuid,md5('race')::uuid,1,'{\"response\":\"accepted\"}');" > "$testdir/a" 2>&1 & first=$!
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "set role authenticated; select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);select public.preparation_command(md5('race-b')::uuid,'respond',md5('other-service')::uuid,md5('race')::uuid,1,'{\"response\":\"declined\"}');" > "$testdir/b" 2>&1 & second=$!
wait "$first"; a=$?
wait "$second"; b=$?
set -e
if ! { { test "$a" = 0 && test "$b" != 0; } || { test "$a" != 0 && test "$b" = 0; }; }; then cat "$testdir/a" "$testdir/b"; exit 1; fi
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "select public.test_assert((select version=2 from preparation_private.tasks where id=md5('race')::uuid),'concurrent responses keep one committed update');select public.test_assert((select count(*)=1 from preparation_private.audit where target=md5('race')::uuid),'concurrent loser leaves no false audit receipt');"

# Two first-time coordinator saves must produce one plan and one audit receipt.
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "insert into public.pulse_services values(md5('plan-race')::uuid,'Fictional plan race',current_date+10,'09:00');"
set +e
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "set role authenticated;select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);select public.preparation_command(md5('plan-race-a')::uuid,'plan',md5('plan-race')::uuid,md5('plan-race')::uuid,0,'{\"coordinator_email\":\"coordinator@example.test\"}');" > "$testdir/plan-a" 2>&1 & first=$!
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "set role authenticated;select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);select public.preparation_command(md5('plan-race-b')::uuid,'plan',md5('plan-race')::uuid,md5('plan-race')::uuid,0,'{\"coordinator_email\":\"other@example.test\"}');" > "$testdir/plan-b" 2>&1 & second=$!
wait "$first"; a=$?
wait "$second"; b=$?
set -e
if ! { { test "$a" = 0 && test "$b" != 0; } || { test "$a" != 0 && test "$b" = 0; }; }; then cat "$testdir/plan-a" "$testdir/plan-b"; exit 1; fi
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "select public.test_assert((select count(*)=1 from preparation_private.plans where service_id=md5('plan-race')::uuid),'concurrent first saves create one plan');select public.test_assert((select count(*)=1 from preparation_private.audit where target=md5('plan-race')::uuid),'concurrent first saves create one audit receipt');"
