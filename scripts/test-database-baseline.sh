#!/usr/bin/env bash
# Empty local PostgreSQL only. Never reads connection strings or hosted state.
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C
container="${PULSE_TEST_POSTGRES_CONTAINER:?Use a disposable local PostgreSQL test container}"
fixture=tests/database-baseline
created=()
cleanup() {
  for db in ${created[@]+"${created[@]}"}; do
    docker exec "$container" dropdb -U postgres --if-exists "$db"
  done
}
trap cleanup EXIT
migrations=(supabase/migrations/*.sql)
for state in clean legacy; do
  db="pulse_replay_${RANDOM}_$state"
  docker exec "$container" createdb -U postgres "$db"
  created+=("$db")
  {
    cat "$fixture/platform.sql" src/lib/schema.sql "$fixture/prerequisites.sql"
    if [[ "$state" == legacy ]]; then
      cat supabase/migrations-pending/prayer_wall.sql
    fi
    for file in "${migrations[@]}"; do
      printf '\n\\echo Applying %s\n' "$file"
      if [[ "$file" == *_private_access_baseline.sql ]]; then
        # Exercise missing optional modules first without committing anything.
        # Strip only this migration's outer transaction, then roll back.
        if [[ "$state" == clean ]]; then
          echo 'begin;'
          sed '1{/^begin;$/d;};${/^commit;$/d;}' "$file"
          echo 'rollback;'
        fi
        cat "$fixture/optional-routines.sql"
        sed '/^insert into vault/d' tests/site-care/watchdog-fixture.sql
        sed '/^create extension/d' scripts/hosted-site-care/prepare-schedule.sql
        cat scripts/hosted-site-care/watchdog.sql
      fi
      if [[ "$state" == legacy ]]; then
        case "$file" in
          *_fail_closed_staff_access.sql) cat tests/staff-guards/legacy.sql ;;
          *_private_access_baseline.sql) cat "$fixture/legacy.sql" ;;
        esac
      fi
      cat "$file"
      if [[ "$file" == *_treasury_access.sql ]]; then
        cat "$fixture/treasury-policies.sql"
      fi
    done
    if [[ "$state" == clean ]]; then
      # Exercise the absent-feature path too, then install the optional script.
      cat supabase/migrations-pending/prayer_wall.sql
    fi
    cat "$fixture/access.sql" "$fixture/consent.sql" "$fixture/leadership.sql"
    # Re-running the bootstrap must not replace the versioned role helper
    # or restore the old read-all recording policy.
    if [[ "$state" == legacy ]]; then
      cat src/lib/schema.sql "$fixture/access.sql"
    fi
  } | docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$db"

  # Compare DDL, views, policies, routine bodies and grants without writing a dump.
  digest=$(docker exec "$container" pg_dump --schema-only --no-owner -U postgres "$db" |
    sed '/^\\restrict /d; /^\\unrestrict /d' | shasum -a 256)
  if [[ "$state" == clean ]]; then
    expected=$digest
  elif [[ "$digest" != "$expected" ]]; then
    echo "Clean and upgraded schema or grants differ" >&2
    exit 1
  fi
done
echo "PASS clean and legacy schemas match after ${#migrations[@]} migrations"
