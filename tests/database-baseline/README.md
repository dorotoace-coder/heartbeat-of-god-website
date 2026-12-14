# Local database replay

Use an isolated PostgreSQL 17 test container with networking disabled and no
mounted data. Set `PULSE_TEST_POSTGRES_CONTAINER` to that container and run
`bash scripts/test-database-baseline.sh`. The pilot database job also runs
this check, staff guards, inquiry status and directory permissions.

The runner creates two disposable databases, loads the initial schema and
historical contracts, then runs the ordered migrations in filename order.
The clean path first exercises the pending change without optional objects
inside a rolled-back transaction. It installs the standalone Prayer Wall
afterward. The upgrade case includes the old counter path, excess permissions,
the watchdog without row security and a repeat bootstrap. Both paths exercise
the real watchdog installer against fake local scheduling and HTTP functions.

Each path checks effective access under the application roles, rolls back
test records and compares schema-only hashes including grants. Both databases
are dropped on exit. No dumps or customer data are published.

## Limits of the comparison

- The local platform models public-schema defaults for testing only. The
  historical profile, registration and Treasury fixtures model column types,
  nullability, policies, callers and the monthly view shape. They supply no
  operational approval limits or payment logic.
- Nine older routine bodies are substitutes in `optional-routines.sql`.
  Compare their argument and return types, callers and paths. Review the live
  dependencies privately before changing a path. No production business logic
  is replaced. Testing a signature cannot validate a payment.
- The service mapping permits direct reads only for Attendance submitters.
  The shared picker retains its separate authorization. Site Care keeps its
  existing privileged routines. No jobs or alerts are activated.
- Run `bash scripts/test-pulse-node.sh` with `PGLITE_MODULE` pointing at the
  installed PGlite entry point. Missing dependencies, skipped tests and TODO
  tests fail this gate. Browser checks require separate local fixtures.
- Run `bash scripts/check-public-safe.sh` after staging. Inspect asset content
  and metadata privately as well.

## Read-only review for this draft

Run `scripts/private-access-history.sql` as a metadata query. Pass only its
single JSON snapshot value on standard input to
`node scripts/check-private-access-plan.mjs`. The checker is offline. It
compares the reviewed aggregate of hosted version/name pairs and the local
filename inventory, rejects missing, changed or duplicate versions and an
already applied candidate, then prints the one candidate and its file digest.
This check is specific to this release. A digest of filenames does not verify
historical file contents.

The reviewed histories have 65 common names, 26 with different timestamps,
and 10 additional historical entries on the hosted side. Preserve both
histories. Do not use a bulk push, replay the older files, repair the ledger
or apply test fixtures to a hosted project. Stop if the check fails, the
pending file differs from the reviewed commit, or the catalog has changed.
A later authorized release must apply only the reviewed file through a
single-migration operation and verify the ledger and effective permissions.
