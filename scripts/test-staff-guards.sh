#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="${PULSE_TEST_POSTGRES_CONTAINER:?Use a disposable local PostgreSQL container}"
db="staff_guard_test_$$"
docker exec "$container" createdb -U postgres "$db"
trap 'docker exec "$container" dropdb -U postgres --if-exists "$db"' EXIT
{
  sed -n '/^do .*pg_roles/p' tests/marriages/sql/bootstrap.sql
  cat tests/preparation/bootstrap.sql src/lib/schema.sql \
    supabase/migrations/*_service_preparation.sql tests/duty-pastor-report/fixtures.sql \
    supabase/migrations/*_duty_pastor_report.sql supabase/migrations/*_duty_absence.sql \
    tests/member-absence/fixtures.sql supabase/migrations/*_ministry_followup_board.sql \
    supabase/migrations/*_member_absence_followup.sql supabase/migrations/*_department_service_reports.sql \
    tests/staff-guards/prerequisites.sql supabase/migrations/*_outreach_followup_history.sql \
    supabase/migrations/*_newcomer_followup.sql supabase/migrations/*_heartbeat_marriages_*.sql \
    supabase/migrations/*_sermon_delete_access.sql supabase/migrations/*_service_creation_media_workflow.sql \
    tests/staff-guards/legacy.sql
  # Replay the legacy policy section without copying any historical seed content.
  sed '/^INSERT INTO daily_words/,$d' supabase/migration-2026-11-08-live.sql
  echo 'COMMIT;'
  cat tests/staff-guards/legacy.sql supabase/migrations/*_fail_closed_staff_access.sql \
    tests/staff-guards/access.sql tests/staff-guards/confirmation.sql
} | docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db"
