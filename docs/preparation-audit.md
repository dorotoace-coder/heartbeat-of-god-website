# Service preparation audit

Scope: shared-calendar service creation, coordinator setup, duty creation/editing, primary and backup responses, progress, funding request/link/approval/handover/receipt/settlement, cancellation/rescheduling, worker next actions and Pastor attention. This is a bounded engineering audit, not a guarantee that all possible financial exceptions are self-service.

## Findings and prepared fixes

| Finding | Consequence | Prepared change |
| --- | --- | --- |
| A rejected/voided request without an advance still blocked Done | A closed financial request could leave completed work stuck | Permit manual completion for a closed, unreleased request; no expense becomes paid |
| Replacing a voided expense always required a receipt | A request voided before any handover could never be replaced | Permit replacement before release; retain old/replacement links and require fresh approval. Released advances still require a receipt |
| A direct Treasury payment could bypass the preparation wrapper’s receipt check | A linked expense could be marked paid without the required preparation evidence | A private trigger enforces the same receipt/amount/balance invariant on linked paid transitions; unlinked Treasury expenses retain their workflow |
| Calendar permission failures looked like lack of access | The create control could disappear on a network error | Bounded permission check with an explicit retry; no grant change |
| Worker-account errors named the coordinator and feedback was distant | The person could fix the wrong field or miss the error | Action-specific messages beside the duty/create form; failed entries remain |
| Simultaneous first coordinator saves could hit a raw unique conflict | One request could receive an unclear database error | Serialise first-plan creation; one plan and audit receipt; stale second change rejected |
| Service ordering/default used date alone | An earlier service today could be chosen ahead of the next start | Chronological choices; next actual WAT occurrence, excluding cancelled preparation when possible |
| An authorised calendar creator may not be assigned to preparation | A newly created service could be described as selected although absent from their scoped board | Explain that the Lead Pastor must appoint its coordinator; no preparation access is granted |
| Partial response data could reach rendering | Missing date/time/funding fields could crash or mislead the page | Validate response shape before rendering; show a recoverable load error |

Service creation now disables competing preparation controls during its save. Preparation commands also have an immediate click guard. Service-level changes must name the same service in their audit target. The existing finance row is locked when preparation commands inspect it, so an approval-state transition cannot race that check within the transaction.

## Verification

- The old rejected/voided completion and replacement dead ends were reproduced in a throwaway database before applying the candidate migration there.
- The corrected disposable database suite checks role isolation, anonymous/raw access denial, idempotency, stale/revoked access, independent approvals, advance versus paid expense, receipts, variance adjustment, retained replacement history, cancellation/rescheduling and competing real transactions.
- Browser checks use fictional sessions and an intercepted local API; they separately check mobile/desktop, normal/reduced motion, native/autofill fields, permission retry, uncertain-save retry, disabled competing controls, inline errors, current-login coordinator, duty form visibility, malformed response recovery, backup/worker/finance separation and the end-to-end normal funding flow. They do not prove production authentication or real money movement.
- Existing standalone, training, help, journey, pilot-database, type, lint and production-build checks remain separate regressions.
- Live inspection is read-only: private schema grants/RLS, signed-in versus anonymous entry privileges and the Lead Pastor state projection. No fake hosted services, duties, expenses or messages are created.

## Remaining limits and rollout

- Submitted receipts cannot be edited in this page. A dedicated controlled receipt-revision workflow is not implemented; do not claim a wrong submitted actual cost can be corrected here or that every financial exception is ready. Keep evidence and escalate for a separately reviewed correction instead of deleting records.
- Cancelling preparation stops new acceptance/progress; settlement evidence remains. There is no reopen-cancelled-plan control.
- Funding request amount is not freely editable after creation. Financial corrections retain existing Treasury authority and evidence rules.
- There are no automatic messages, reminders or backup activation. Training restrictions, attendance permissions and Treasury approval rights are unchanged.
- A real signed-in Pastor/worker pilot is still required. Local fixtures and live read-only checks do not substitute for the person saving an actual service/duty and confirming availability.

One additive migration is prepared: `20261211054710_preparation_recovery_audit.sql`. It replaces the private preparation command function and adds one private trigger for linked Treasury paid transitions; it creates no new business records, tables, roles or scheduled jobs. Existing public wrappers, RLS, Treasury insertion/decision/payment authority guards and metadata-only audit storage remain authoritative. Production migration, merge and deployment require separate approval.

Rollback: reviewed application rollback; review function/trigger rollback separately because it restores the documented recovery dead ends and linked-payment evidence bypass. Preserve preparation, expense-link and Treasury evidence. Do not delete financial records to hide an issue.
