# My next action

A small worker entry card and a Lead Pastor service-attention summary, using the existing preparation API and commands. No new migration, job, delivery channel, dependency or access grant.

## Worker

The card appears on member home and staff department landing pages. A dedicated My next action link opens the same card. It shows one personal duty at a time: an outstanding purchase receipt, a changed-time notice, an availability response, a blocker or ongoing preparation. Other duties remain on the service board. Only owner/backup assignments belonging to the signed-in actor become personal actions, even if a coordinator can read other duties.

“I’m available” and “I need cover” write the existing accepted/declined response through its current server-side scope/version checks. A request for cover is recorded for the coordinator; it does not send a message or activate a backup. Backup availability remains separate from primary responsibility. Duty availability is not attendance. The training link retains existing enrolment and department restrictions; the card does not invent training progress.

Cancelled/completed duties leave the personal queue, except a released advance still needing its recipient’s receipt. Service changes stop availability prompts until coordinator review. Purchase receipts remain available for follow-through. Links select the service and focus the relevant duty after it loads; unauthorised IDs never expand the API response.

## Newcomer follow-up

When the signed-in worker is the named follow-up person for a newcomer, the card also shows that newcomer's soonest open checkpoint (welcome message, phone call, or visit or video call) and their open next step, ordered together by WAT due time (after the three checkpoints with no next step yet, a prompt to set one) and a link to their follow-ups on the board. It stays hidden when there is nothing to do. See `docs/newcomer-followup.md`.

## Pastor

The overview shows up to three visible services, prioritising Needs cover, then Needs attention, Not started and Ready, with a link to all preparation. It calls out missing coordinators, service-time review, pending responses, overdue duties, blockers and unsettled funding. Counts may overlap; they are reasons to open the actual records, not a sum of distinct people.

Ready means all active recorded duties are done, with no unresolved response/time/funding issue. It does not certify attendance or whole-church readiness. Past/cancelled services remain when funding follow-through is outstanding. The summary is shown only when the existing preparation API confirms Lead Pastor authority. General administrators do not acquire this authority or Treasury approval rights.

## Failure and verification

Initial load and refresh hide stale action controls. A failed load gives a retry instead of a false zero/ready claim. Response saves disable concurrent clicks, preserve the idempotency key after uncertain results, and reload confirmed state. Stale updates retain the existing refresh-before-change message. Time labels are WAT, and the attention snapshot advances on refresh; no live-presence or automatic monitoring claim is made.

- `node --test tests/preparation/*.test.mjs`: personal scope, backups, cancellation, changed times, readiness, overdue/cover priority, receipt follow-through, existing repository timeout/retry contracts.
- `scripts/test-next-action-browser.mjs`: fictional local adapter; uncertain-save retry without duplicate changes, availability, cover, backup, receipt entry, load-error recovery, duty deep link, Pastor summary and empty state at 390/1280px with both motion settings. No hosted writes.
- Build uses the repository CI compiler (`npm run build -- --webpack`); default Turbopack encountered a local process/port restriction. Lint and standalone regressions are checked separately.

No reminders, outbound emails, attendance writes, automatic replacements, curriculum publication or financial approvals are performed by this UI. A real staff pilot remains necessary after separate production approval.
