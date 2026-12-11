# Newcomer follow-up (step 1)

Every first-time visitor or new convert entered through People Intake, who agreed to be contacted, gets one follow-up plan with three checkpoints:

| Checkpoint | Due |
| --- | --- |
| Welcome message | 24 hours after the intake is saved |
| Phone call | 36 hours after the intake is saved |
| Visit or video call | by 23:59 Lagos time (WAT) on the seventh ministry day after the intake |

Times are measured from when the worker saves the person, and every date is shown in Lagos time. There is no public form: only workers with People Intake access (Attendance, Pastor) start a plan. Nothing in this feature sends a message, makes a call or sets a reminder; workers do the follow-up and record it.

## Who does what

- **Intake worker** chooses *First-time visitor* or *New convert* under *Who is this?* and ticks the permission box only if the person agreed to a message, a call and a visit. Without permission the person is saved with no tasks and shows **No contact permission** in the People directory. The worker sees only an operational message and counts, never notes or history.
- **Follow-Up Lead** is a role the Pastor gives to members of the follow-up team (Follow-up board → *Follow-Up Lead role*). No names are written in code. The Lead (and the Pastor) assigns one named **follow-up person** per newcomer, sees overdue checkpoints and reviews No response closures.
- **Follow-up person** sees their next checkpoint in *My next action* on the calm home and under *Assigned to me* on the Follow-up board.

## Attempts and contacts

Each log entry is either an **attempt** (no answer, message sent, left voicemail) or a **contact** (two-way: call answered, reply received, visit made, video call held). A message sent on its own is an attempt. Only a contact completes a checkpoint, and it also completes any earlier checkpoint still open (an answered call means the person has been welcomed). A message reply does not complete the phone call.

## No response

After **three call attempts**, with at least **72 hours** between the first of them and the closure, and no answered call, the follow-up person (or the Lead) can close the plan as **No response**. The person stays on the board, flagged for the Lead, who can **reopen** it (open checkpoints get fresh due dates and the call-attempt count starts again) or **keep it closed**. Nothing is deleted.

## Registered twice

If a newcomer is entered again with the same phone number (last ten digits, so `+234 803…` and `0803…` match) or the same name and first-visit date, the new person record is linked to the existing plan and no second plan is created. The worker is told they were already registered. If the first intake had no permission and the second one does, the existing plan opens.

## Privacy

- Plans, checkpoints and the append-only history are readable only by the Pastor, Follow-Up Leads and the assigned follow-up person. History rows cannot be edited or deleted.
- Attendance and Evangelism heads see counts only (open, overdue, unassigned, awaiting review).
- The Pastor's *Needs attention* lists overdue newcomers and No response closures by name; the database returns names only to the Pastor and Follow-Up Leads.

## Database

Migration `supabase/migrations/20261211134700_newcomer_followup.sql` adds new tables (`followup_leads`, `newcomer_followups`, `newcomer_checkpoints`, `newcomer_registrations`, `newcomer_followup_events`), the helper schema `newcomer_private`, the RPCs `newcomer_intake`, `newcomer_assign`, `newcomer_record`, `newcomer_close_no_response`, `newcomer_review`, `followup_lead_set`, `newcomer_followup_board`, `newcomer_attention`, `newcomer_followup_summary`, `newcomer_access`, and one more Pulse Help topic (`newcomer-followup`) with every earlier help rule kept as it was. It changes no existing rows.

## Verification

- `node --test tests/newcomer-followup/model.test.mjs`: due-date maths across the Lagos day, month and year; attempt versus contact; the no-response rule; duplicate matching; My next action ordering.
- `PGLITE_MODULE=… node --test tests/newcomer-followup/database.test.mjs`: the migration in an in-memory PostgreSQL with fictional accounts: three checkpoints, permission, duplicates, retries, append-only history, row privacy, No response and Lead review, attention list and anonymous denial.

## Rollout (needs Pastor approval)

1. Apply the migration to the database.
2. Give the Follow-Up Lead role to one or more follow-up team members.
3. Merge and deploy the app. Until the migration is applied, the new screens stay hidden and intake of newcomers asks the worker to use *Member or returning visitor*.
4. Add the Pulse Help guide below to the private help pack and import it.

## Pulse Help guide entry

For the private authoring pack (`guides-source.ts`), id `newcomer-followup`:

```json
{
  "id": "newcomer-followup",
  "title": "Follow up a newcomer",
  "where": "People Intake, My next action and the Follow-up board",
  "summary": "First-time visitors and new converts who agreed to contact get a welcome message within 24 hours, a phone call within 36 hours and a visit or video call within 7 days.",
  "steps": [
    "When saving a person, choose First-time visitor or New convert under Who is this?, and tick the permission box only if they agreed to a message, a call and a visit.",
    "Your next newcomer checkpoint appears in My next action. Choose Open my follow-ups.",
    "On the newcomer's card, choose Log an attempt or contact. Pick the checkpoint and what happened: an attempt if there was no conversation yet, a contact if you spoke or they replied.",
    "After three call attempts over about 72 hours with no answer, open No response? and close the plan. Your Follow-Up Lead reviews it."
  ],
  "confirmation": "The card shows the checkpoint as Done, or the attempt count goes up. History lists who recorded it and when.",
  "recovery": "If a save was not confirmed, retry the same details before changing them. If the person was already registered, Pulse OS links them to the existing plan instead of starting another."
}
```
