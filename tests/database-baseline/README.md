# Local database replay

Use only an isolated PostgreSQL 17 test container without a network or mounted
data. Set `PULSE_TEST_POSTGRES_CONTAINER` to that container and run
`bash scripts/test-database-baseline.sh`. The existing pilot test also runs
this check, staff guards, inquiry status and directory permissions.

The runner creates two disposable databases, loads the historical dependencies
and initial public schema, then runs the ordered migrations in filename order.
The clean path has no Prayer Wall until after the migrations. The upgrade path
has the standalone feature with its former search path, permissive policies,
excessive table, schema and routine grants, and an obsolete recording policy.
Only the test runner installs the optional feature in both paths.

Each path checks access using the application roles, rolls back test records and
compares hashes of schema-only dumps including grants. A random dump delimiter
is excluded. Both databases are dropped on exit. No dumps or test records are
published. No connection string, production history or remote credentials are used.

## Limits and review

- The pre-migration contracts in `prerequisites.sql` model Auth, Storage,
  profiles, registrations and the Treasury objects referenced by the SQL.
  The legacy monthly view is a stand-in to exercise invoker rights. There are
  no payment implementations, production records or inferred financial rules.
- Passing this check demonstrates convergence for these inputs. It does not
  certify hosted schema parity, reconstruct missing production history or
  authorize a reset. Before any release, compare a privately reviewed,
  schema-only inventory of the original dependencies and grants. Resolve
  drift separately. Never apply fixtures or old bootstrap files to a project.
- Private records are accessible through existing authorized routines. The
  weekly mapping is readable by Attendance submitters for the invoker picker.
  The shared picker retains its own checks for other authorized workspaces.
- Run `bash scripts/test-pulse-node.sh` with `PGLITE_MODULE` pointing at the
  installed PGlite entry point. Missing dependencies, skipped tests and TODO
  tests fail this gate. Browser checks require separate local fixtures.
- Run `bash scripts/check-public-safe.sh` after staging. The source scan covers
  staged additions. Review binary content, metadata and identifiers privately.
  Automated checks cannot classify every name or sensitive record.
