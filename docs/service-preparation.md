# Service preparation — Phase 1

Draft implementation for one-service operational readiness. It uses existing shared calendar IDs, verified logins and Treasury expense records. No new dependencies. No production migration, deployment, messaging, attendance writes or financial transfers are performed by development/test scripts.

## Small everyday workflow

1. Open **Service preparation** from the Pastor workspace, a staff menu, or **My service duties** on member home. Treasury also links directly to funding requests.
2. The Lead Pastor chooses a real shared-calendar service (or uses the existing Add service control) and appoints a coordinator using an existing verified login email. Future services are deliberately selected from recorded calendar occurrences, not invented dates or a second schedule.
3. The coordinator adds a duty with its area, responsible worker, optional backup, deadline and optional arrival time. Input and display use Lagos time (WAT). An edit resets acceptance and progress so stale commitments are not carried forward.
4. The responsible person accepts or declines. A backup responds separately. A coordinator can activate a confirmed backup; confirmation alone does not silently replace the responsible person. Task progress and church attendance are separate.
5. The responsible person or coordinator requests the actual needed amount/currency for a duty. No sample totals, automatic approvals or outgoing payments.
6. An authorized Treasury officer links a matching existing expense, or creates one through the existing expense INSERT/RLS rules. Decisions and payment invoke the existing Treasury guards; a person cannot approve their own expense request. Service-coordinator authority does not grant Treasury access.
7. Treasury records the reference for an actual handover after expense approval. This is an operational advance record, not a paid expense in the financial summary. The recipient submits the real receipt reference and actual cost separately.
8. Treasury reviews the receipt and confirms the ledger payment through the existing payment guard. The wrapper refuses mismatched amounts/currencies or an unaccounted-for balance. If the actual amount differs, the prior expense must be voided through the existing authorized process, a matching replacement requested/approved, and the actual return/additional-funding reference recorded. Links to both expenses remain in history; an advance and a voided request are never counted as additional paid expenses.

The board shows visible-duty counts only, not a claim that the whole church is ready. Outstanding advances remain visible even when a duty is cancelled. Submitted receipts are not labelled settled until the linked paid record matches and any difference is accounted for. File uploads are not added; receipt references use the existing financial evidence process.

## Scope and authority

- Only the existing Lead Pastor authority appoints/replaces a coordinator. General administrator access does not silently acquire this authority.
- Coordinators manage only their assigned service. Workers see/respond to their own duties and assigned backup duties; a former owner loses write access when a confirmed backup takes over.
- Treasury sees funding requests and permitted expense choices. The implementation targets the current HBG shared calendar; it does not introduce a multi-church tenancy model.
- All new tables are in an unexposed private schema with RLS, with direct table privileges revoked. Public functions are invoker wrappers; narrowly granted private implementations have explicit actor/scope checks and empty search paths. Existing financial RLS, role grants and functions remain unchanged.
- Version checks reject stale updates. Per-actor request IDs make retries safe; a reused key with changed contents is rejected. Revoked coordinators cannot regain access by replaying old commands. Financial inserts and task links share a transaction so failed linkage cannot leave an extra expense.
- Server-side audit entries record actor/action/target/version/time, not private care narratives. Expense replacement references are retained. Retention changes and bulk exports are outside this phase.
- Cancelling preparation stops new acceptance/progress. Existing purchase receipts and financial corrections can still be processed. Changed service dates/times require explicit coordinator review and fresh duty confirmation; there are no reminders to silently keep pointing at an old date.
- Nothing marks a worker absent, changes membership, suspends an account, grants other department access or publishes curriculum.

## Verification

- Build and lint; existing non-blocking warnings are reported separately.
- `node --test tests/preparation/model.test.mjs tests/preparation/repository.test.mjs`: Lagos midnight/date validation, truthful scoped counts, cancelled advances, funding labels, response confirmation, stale/revoked access errors and stalled RPC deadlines.
- `PULSE_TEST_POSTGRES_CONTAINER=<local container> bash scripts/test-preparation.sh`: a throwaway PostgreSQL database tests actual function permissions, independent roles, retry safety, version conflicts, real concurrent transactions, backup activation, revoked coordinators, cancellation/rescheduling, receipt/amount differences, expense replacement and settlement. Fixtures are fictional and destroyed after tests. Existing Treasury contracts are represented by local fixture guards; no hosted financial records are used.
- Existing pilot database and standalone regression suites remain separate checks. Both new test sets are wired into Pulse quality CI.
- `scripts/test-preparation-browser.mjs` runs against a localhost build with a fictional Supabase adapter. It checks setup, uncertain-save retry without duplicate creation, worker scope, self-approval rejection, a separate reviewer, handover, receipt, completion and settlement at 390px/1280px in both motion modes. SQL tests verify the real authorization separately. Browser screenshots contain fictional data only.

Run the local app with `npm run build` followed by `npm run start -- --hostname 127.0.0.1 --port 3242`, without hosted environment credentials. Set `PLAYWRIGHT_MODULE` to an available Playwright test module and `CHROME_PATH` if needed, then run the browser script. The adapter expects the placeholder Supabase host and blocks unrelated providers.

## Release and rollback

A new additive migration is prepared, not applied to production: `20261206125048_service_preparation.sql`. The existing Treasury enum/table/function contract was inspected read-only before implementing the link. It must be rechecked before production release if that contract changes.

After separate production approval: apply the migration, verify live grants/functions with read-only checks, merge/deploy the reviewed source, and run read-only smoke checks. Staff should then conduct the first real service pilot with their own logins and real receipts under normal financial authorization. No test should create fake production duties or expenses.

Rollback the UI through the normal reviewed source rollback. Preserve new private preparation/audit/funding records and linked Treasury entries for review; do not drop tables or delete financial records to hide an issue. The migration does not alter existing Treasury/attendance functions or install jobs.

## Deferred phases

Automatic reminders, WhatsApp posting, availability/leave calendars, private absence follow-up, departure workflows, pastoral meeting acknowledgements, naming/dedication, baptism classes/certificates and further marriage logistics remain subsequent work. No cron, email delivery, WhatsApp integration, paid plan or new runtime is activated here.

## Setup form recovery

The shared Add service control reads the visible input values on save, including native date/time or autofill edits that have not dispatched React change events. It intentionally is not a nested HTML form because it also appears inside the Media recording form. Empty fields receive a specific inline message and focus; failed requests preserve values; requests have a deadline and concurrent clicks are ignored. Existing date/time uniqueness handles uncertain retry without creating a second service.

In preparation, the newly saved/existing service is selected before refreshing. Calendar creation is shown through the existing `can_add_pulse_service` check, rather than a separate Lead Pastor-only UI gate. No calendar permissions are granted: pastoral assignment alone is insufficient; existing Attendance, Treasury or Media creation access still governs.

Coordinator lookup failures are explained beside the coordinator form. A contact record is not an authenticated login. Use my login email fills the current verified session's address, but saving still uses the existing server-side account check. Add duty appears only after the service plan is successfully saved.

`scripts/test-service-setup-browser.mjs` reproduces the former visible-input/empty-state bug against the previous build with `EXPECT_OLD_BUG=1`. Against the corrected build it checks native-value saving, retry, automatic service selection, an inline unregistered-account failure, current-login selection, duty form visibility and the unchanged calendar permission gate at mobile/desktop widths and both motion settings. All identities are fictional. The existing service/media and preparation workflows remain separate regression checks.
