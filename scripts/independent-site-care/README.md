# Independent availability and private diagnostic snapshots

Preparation only: release and activation require approval. This does not replace or reconfigure existing hosted checks.

The GitHub-hosted workflow checks a fixed public `/api/site-health` endpoint about every ten minutes, off the hour. That endpoint makes one bounded anonymous read of published recording metadata and returns only a boolean, with no caching. An empty library is valid. Unlike a successful static page or a fallback empty event list, a failed database connection returns 503. Two failed attempts twenty seconds apart fail the workflow.

GitHub Actions is outside Supabase and the operator's Mac. Scheduled Actions are best effort: delays or dropped schedules are possible and inactive public repositories can have schedules disabled. This is supplementary detection, not an uptime SLA. The script uses the runner's Node runtime, no npm install, provider key, model or new paid service. Verify current Actions allowance before activation; do not upgrade billing.

## Activation and notification verification

1. Approve the migration, merge and website deployment. No diagnostic schedule is activated by migration.
2. Manually dispatch the reviewed workflow while its gate is disabled to verify the workflow exists. Enable repository Actions workflow notifications for the responsible operator, especially failed runs. GitHub notifications depend on that account's settings: do not claim alert delivery without a controlled failed-run receipt and operator confirmation.
3. After activation approval set repository variable `HBG_EXTERNAL_MONITOR_ENABLED=1`, dispatch a healthy run and verify it checks the production endpoint. No service-role or Telegram credential is used. The manual-only `test_failure` option deliberately fails the workflow without contacting or changing the production site; verify that one controlled failure reaches the operator, then dispatch a normal healthy run. Normal GitHub notifications are the initial alert path; Telegram forwarding is not configured by this release.
4. Apply `prepare-snapshots.sql`; it creates the 15-minute diagnostic job paused. Verify one owner-executed sample and public-role denial, then activate using `activate-snapshots.sql` after approval. Observe an automatic row with its timestamp.

Snapshots retain seven days of size, read/write counters, cache hits, temporary bytes, deadlocks, connection counts and server-start timestamp. They contain no query text, contacts or credentials. RLS is enabled and no browser role can read or execute the collector. Do not expose this schema through the Data API. The primary timestamp index also bounds retention cleanup. About 96 small rows/day, approximately 672 retained; one sample performs catalog/statistics reads plus an insert and indexed retention deletion.

These are cumulative diagnostic counters, not vendor disk-credit percentage, CPU or actual RAM metrics. Compare deltas only within the same server-start interval; database-stat resets also require treating decreased counters as a reset. They cannot prove the cause of the previous incident, nor capture during a total database outage. No self-restarts, access changes, publications or ministry messages.

## Rollback

Set `HBG_EXTERNAL_MONITOR_ENABLED=0` to skip the independent job. Pause snapshots with `pause-snapshots.sql`. Preserve collected records for review. Existing hosted site care remains unchanged.
