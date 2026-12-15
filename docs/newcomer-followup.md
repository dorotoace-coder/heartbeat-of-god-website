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
- **Follow-up person** sees their next checkpoint or next step in *My next action* on the calm home and under *Assigned to me* on the Follow-up board.

## Attempts and contacts

Each log entry is either an **attempt** (no answer, message sent, left voicemail) or a **contact** (two-way: call answered, reply received, visit made, video call held). A message sent on its own is an attempt. Only a contact completes a checkpoint, and it also completes any earlier checkpoint still open (an answered call means the person has been welcomed). A message reply does not complete the phone call.

## Next step

The follow-up person (or the Follow-Up Lead or Pastor) records what should happen next, with a due date:

- **Choices:** Call again, Visit, Invite to Sunday service, Invite to Foundation School, Invite to a department or prayer meeting, Other. An optional short detail (up to 140 characters) can be added; *Other* needs one.
- **Due date:** a date from today up to 90 days ahead. It is due at **23:59 Lagos time** on that date. The form suggests seven days from today.
- **Where it is set:** in the same save as *Log an attempt or contact*, or on its own with *Set next step* / *Change next step* on the newcomer's card.
- **One at a time:** setting a new next step replaces the open one. The replaced step stays in the append-only history.
- **Done:** *Mark next step done* asks what happened (required) and can set the following next step in the same save.
- **Overdue:** after 23:59 Lagos time on its date, the next step shows **Overdue** on the card and in *My next action*, puts the card in the board's Overdue lane, counts in the overdue number heads see, and is listed under **Next step overdue** in the Pastor's and Lead's *Needs attention*.

### After the three checkpoints

When the welcome, call and visit are all complete, the plan is **not** closed. It stays open with the status **Next step**:

- If no next step is set yet, *My next action* asks the follow-up person to set one, due by the end of that Lagos day.
- When a next step is marked done with no new one after it, the follow-up is **complete**.
- Under **Refer or close follow-up**, a Follow-Up Lead or Pastor can close a settled or discontinued plan. To refer someone, choose a different person who is a Foundation School teacher or a designated department leader. Check permission to share the name with that person for this referral.
- The recipient accepts in **My next action**. Acceptance records the handoff without enrolling the newcomer. Until then, the plan remains open. If the recipient changes or permission is withdrawn, use **Check matches and pending referrals** to withdraw the referral.

Closing as No response (below) clears any open next step; that flow is otherwise unchanged.

## No response

After **three call attempts**, with at least **72 hours** between the first of them and the closure, and no answered call, the follow-up person (or the Lead) can close the plan as **No response**. The person stays on the board, flagged for the Lead, who can **reopen** it (open checkpoints get fresh due dates and the call-attempt count starts again) or **keep it closed**. Nothing is deleted.

## Registered twice

A matching phone suffix or the same name and first visit date puts the intake on hold. A lead checks both identities before deciding. Linking leaves the original plan and its permission unchanged. A separate person gets their own plan and only gets tasks if they agreed. If unsure, leave the review pending. The general ministry request form does not start newcomer checkpoints.

## Privacy

- The Pastor, Follow-Up Leads and the assigned follow-up person can read the plan and record next steps. The named referral recipient sees the name and destination only. History rows cannot be edited or deleted.
- Attendance and Evangelism heads see counts only (open, overdue, unassigned, awaiting review).
- The Pastor's *Needs attention* lists overdue checkpoints, overdue next steps and No response closures by name; the database returns names only to the Pastor and Follow-Up Leads.

## Database

The identity and consent migration adds private intake receipts, review and referral records. It leaves earlier links intact. Review historical links separately before relying on previously inherited permission.

Migration `supabase/migrations/20261211134700_newcomer_followup.sql` adds new tables (`followup_leads`, `newcomer_followups`, `newcomer_checkpoints`, `newcomer_registrations`, `newcomer_followup_events`), the helper schema `newcomer_private`, the RPCs `newcomer_intake`, `newcomer_assign`, `newcomer_record` (with an optional next step), `newcomer_set_next_step`, `newcomer_next_step_done`, `newcomer_hand_on`, `newcomer_close_no_response`, `newcomer_review`, `followup_lead_set`, `newcomer_followup_board`, `newcomer_attention`, `newcomer_followup_summary`, `newcomer_access`, the open next step and hand-on reason as columns on `newcomer_followups` (statuses `next_step` and `handed_on`), and one more Pulse Help topic (`newcomer-followup`) with every earlier help rule kept as it was. It changes no existing rows.

## Verification

- `node --test tests/newcomer-followup/model.test.mjs`: due-date maths across the Lagos day, month and year; attempt versus contact; the no-response rule; duplicate matching; next-step due time and limits; My next action ordering of checkpoints and next steps.
- The in-memory newcomer tests cover the original migration. Run `bash scripts/test-database-baseline.sh` with a disposable test container to check the current behaviour on both histories.
- `scripts/test-newcomer-followup-browser.mjs`: fictional local build at 390px and 1280px, including next step in My next action, set with an attempt, change, mark done and Handed on.

## Rollout (needs Pastor approval)

1. Apply the migration to the database.
2. Give the Follow-Up Lead role to one or more follow-up team members.
3. Release the app only after the migration is verified and approval is given.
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
    "When saving, or later with Set next step, choose the next step and its due date. Only one is open at a time.",
    "When you have done it, choose Mark next step done and write what happened. Set the following step, or leave it empty when nothing more is needed.",
    "After three call attempts over about 72 hours with no answer, open No response? and close the plan. Your Follow-Up Lead reviews it."
  ],
  "confirmation": "The card shows the checkpoint as Done, or the attempt count goes up. History lists who recorded it and when.",
  "recovery": "Retry an unconfirmed save with the same details. If a possible match appears, wait for the follow-up lead to check it."
}
```
