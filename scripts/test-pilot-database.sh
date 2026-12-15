#!/usr/bin/env bash
# Executes only synthetic fixtures in a new disposable local database.
set -euo pipefail
cd "$(dirname "$0")/.."
container="${PULSE_TEST_POSTGRES_CONTAINER:?Set the local PostgreSQL test container}"
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -c   "DO \$\$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF; END \$\$;"
database="training_pulse_pilot_${RANDOM}_$$"
restored="${database}_restored"
docker exec "$container" createdb -U postgres "$database"
cleanup() {
  docker exec "$container" dropdb -U postgres --if-exists "$database"
  docker exec "$container" dropdb -U postgres --if-exists "$restored"
}
trap cleanup EXIT
cat tests/training-fixture.sql tests/pilot/prerequisites.sql \
  supabase/migrations/*_service_attendance.sql \
  supabase/migrations/*_shared_service_calendar.sql \
  supabase/migrations/*_workers_training.sql \
  supabase/migrations/*_training_formation.sql \
  supabase/migrations/*_attendance_published_services.sql \
  supabase/migrations/*_scoped_training_help.sql \
  tests/training-curriculum-fixture.sql tests/training-security.sql tests/pulse-workspace-access.sql \
  tests/pilot/access-fixture.sql \
  supabase/migrations/*_pilot_access_foundations.sql \
  supabase/migrations/*_shared_service_choices.sql tests/pilot-foundations.sql   tests/journey/prerequisites.sql supabase/migrations/*_welcome_learning_journey.sql tests/journey/lifecycle.sql supabase/migrations/*_event_lifecycle.sql tests/event-lifecycle.sql supabase/migrations/*_hosted_site_care.sql tests/site-care/hosted.sql tests/site-care/watchdog-fixture.sql scripts/hosted-site-care/watchdog.sql tests/site-care/watchdog.sql tests/media/prerequisites.sql supabase/migrations/*_sermon_delete_access.sql tests/media/delete-security.sql tests/service-media/prerequisites.sql supabase/migrations/*_service_creation_media_workflow.sql tests/service-media/security.sql supabase/migrations/*_safe_recording_withdrawal.sql tests/service-media/withdrawal.sql supabase/migrations/20261122094659_live_meeting_configuration.sql supabase/migrations/*_live_meeting_welcome_schedule.sql tests/live-welcome/security.sql supabase/migrations/*_resource_snapshots.sql tests/site-care/resource-snapshots.sql |
  docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$database"
docker exec "$container" createdb -U postgres "$restored"
docker exec "$container" pg_dump -U postgres --no-owner --no-privileges "$database" |
  docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$restored"
fingerprint="select md5(coalesce(string_agg(row_to_json(m)::text,',' order by id,revision),'')) from public.training_modules m;"
original_hash=$(docker exec "$container" psql -XAt -U postgres -d "$database" -c "$fingerprint")
restored_hash=$(docker exec "$container" psql -XAt -U postgres -d "$restored" -c "$fingerprint")
test "$original_hash" = "$restored_hash"
echo "PASS restored curriculum matches the original fixture"

# Keep full-chain and independent access checks mandatory in the existing CI job.
bash scripts/test-database-baseline.sh
bash scripts/test-staff-guards.sh
PG_CONTAINER="$container" bash scripts/test-inquiry-status.sh
PG_CONTAINER="$container" bash scripts/test-program-directory.sh
