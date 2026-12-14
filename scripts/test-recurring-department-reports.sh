#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="${PULSE_TEST_POSTGRES_CONTAINER:?Set a local disposable test container}"
db="recurring_report_test_$$"
docker exec "$container" createdb -U postgres "$db"
trap 'docker exec "$container" dropdb -U postgres --if-exists "$db"' EXIT
cat tests/preparation/bootstrap.sql supabase/migrations/*_service_preparation.sql \
 tests/duty-pastor-report/fixtures.sql supabase/migrations/*_duty_pastor_report.sql \
 supabase/migrations/*_duty_absence.sql supabase/migrations/*_department_service_reports.sql \
 tests/recurring-department-reports/fixtures.sql supabase/migrations/*_recurring_department_reports.sql \
 tests/recurring-department-reports/workflow.sql |
 docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db"
