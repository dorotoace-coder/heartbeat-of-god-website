// Fictional people and accounts only. Runs the newcomer follow-up migration in an
// in-memory PostgreSQL (PGlite) with minimal stand-ins for the tables it builds on.
// Set PGLITE_MODULE to an installed @electric-sql/pglite entrypoint; skipped otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../../supabase/migrations/20261211134700_newcomer_followup.sql', import.meta.url), 'utf8');
const enabled = !!process.env.PGLITE_MODULE;
if (process.env.CI && !enabled) throw new Error('CI requires PGLITE_MODULE for newcomer database checks');

const pastor = '00000000-0000-4000-8000-000000000001';
const lead = '00000000-0000-4000-8000-000000000002';
const owner = '00000000-0000-4000-8000-000000000003';
const other = '00000000-0000-4000-8000-000000000004';
const intake = '00000000-0000-4000-8000-000000000005';
const media = '00000000-0000-4000-8000-000000000006';
let n = 100;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

async function setup() {
  const { PGlite } = await import(process.env.PGLITE_MODULE);
  const db = new PGlite();
  await db.exec(`
create role anon; create role authenticated; create schema auth; create schema training_private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
create function public.staff_workspace() returns text language sql stable as $$select nullif(current_setting('request.workspace',true),'')$$;
create table public.outreach_workers(user_id uuid primary key references auth.users(id), full_name text not null);
create table public.congregation_people(id uuid primary key default gen_random_uuid(), full_name text not null, phone text, address text,
 social_contact text, first_visit date, requests_school boolean not null default false,
 created_by uuid not null default auth.uid() references auth.users, created_at timestamptz not null default now());
create table public.treasury_portal_access(user_id uuid, office text);
create table public.service_attendance_access(user_id uuid);
create table public.pastorate_assignments(user_id uuid, active boolean);
create table public.training_placements(id int);
create function training_private.is_pastor() returns boolean language sql stable as $$select false$$;
create function training_private.can_read() returns boolean language sql stable as $$select false$$;
create function training_private.can_edit(text) returns boolean language sql stable as $$select false$$;
create function training_private.assigned_module(text) returns boolean language sql stable as $$select false$$;
create function public.training_access() returns jsonb language sql stable as $$select '{"allowed":false}'::jsonb$$;
grant usage on schema auth, training_private to authenticated, anon;
grant execute on all functions in schema auth to authenticated, anon;
grant execute on all functions in schema training_private to authenticated;
`);
  await db.exec(migration);
  for (const id of [pastor, lead, owner, other, intake, media]) await db.query('insert into auth.users values($1)', [id]);
  for (const [id, name] of [[lead, 'Example Lead'], [owner, 'Example Owner'], [other, 'Example Other']])
    await db.query('insert into outreach_workers values($1,$2)', [id, name]);
  return db;
}
async function as(db, id, workspace, role = 'authenticated') {
  await db.exec('reset role');
  await db.query("select set_config('request.uid',$1,false),set_config('request.workspace',$2,false)", [id ?? '', workspace ?? '']);
  await db.exec(`set role ${role}`);
}
const intakeCall = (db, id, { name = 'Fictional Newcomer', phone = null, first = null, kind = 'first_timer', permission = true } = {}) =>
  db.query('select newcomer_intake($1,$2,$3,null,null,$4,false,$5,$6) as r', [id, name, phone, first, kind, permission]).then(x => x.rows[0].r);
const rows = async (db, sql, params = []) => (await db.query(sql, params)).rows;
// Move every recorded time on a plan back, so time-based rules can be exercised.
async function age(db, plan, hours) {
  await db.exec('reset role');
  await db.exec('alter table newcomer_followup_events disable trigger newcomer_events_append_only');
  await db.query(`update newcomer_followup_events set occurred_at=occurred_at-make_interval(hours=>$2) where followup_id=$1`, [plan, hours]);
  await db.query(`update newcomer_checkpoints set due_at=due_at-make_interval(hours=>$2) where followup_id=$1`, [plan, hours]);
  await db.query(`update newcomer_followups set registered_at=registered_at-make_interval(hours=>$2),
    next_due_at=next_due_at-make_interval(hours=>$2), next_set_at=next_set_at-make_interval(hours=>$2) where id=$1`, [plan, hours]);
  await db.exec('alter table newcomer_followup_events enable trigger newcomer_events_append_only');
}

test('intake creates exactly three checkpoints with Lagos-day visit due date', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const id = uuid();
  const result = await intakeCall(db, id, { phone: '0803 000 0001' });
  assert.equal(result.outcome, 'created');
  await intakeCall(db, id, { phone: '0803 000 0001' }); // exact retry is accepted
  await assert.rejects(intakeCall(db, id, { name: 'Changed Name' }), /already used/);
  await as(db, pastor, 'pastor');
  const checkpoints = await rows(db, `select step, extract(epoch from due_at-f.registered_at)/3600 as hours,
    to_char(due_at at time zone 'Africa/Lagos','HH24:MI') as lagos_time,
    (due_at at time zone 'Africa/Lagos')::date - (f.registered_at at time zone 'Africa/Lagos')::date as days
    from newcomer_checkpoints c join newcomer_followups f on f.id=c.followup_id order by due_at`);
  assert.deepEqual(checkpoints.map(c => c.step), ['welcome', 'call', 'visit']);
  assert.equal(Number(checkpoints[0].hours), 24);
  assert.equal(Number(checkpoints[1].hours), 36);
  assert.equal(checkpoints[2].lagos_time, '23:59');
  assert.equal(checkpoints[2].days, 7);
  await db.exec('reset role');
  assert.equal((await rows(db, 'select count(*)::int c from congregation_people'))[0].c, 1);
  await db.close();
});

test('no permission: person saved, no tasks, flagged as no contact permission', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const result = await intakeCall(db, uuid(), { permission: false, kind: 'new_convert' });
  assert.equal(result.outcome, 'no_permission');
  await as(db, pastor, 'pastor');
  assert.equal((await rows(db, 'select count(*)::int c from newcomer_checkpoints'))[0].c, 0);
  assert.equal((await rows(db, "select status from newcomer_followups"))[0].status, 'no_permission');
  assert.equal((await rows(db, 'select * from newcomer_followup_board()')).length, 0);
  await db.close();
});

test('duplicates link to the existing plan by phone or by name and first visit', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const first = uuid();
  await intakeCall(db, first, { phone: '+234 803 000 0002', first: '2026-12-06' });
  const byPhone = await intakeCall(db, uuid(), { name: 'Another Spelling', phone: '0803-000-0002' });
  assert.equal(byPhone.outcome, 'duplicate');
  const byName = await intakeCall(db, uuid(), { name: '  fictional   NEWCOMER ', first: '2026-12-06' });
  assert.equal(byName.outcome, 'duplicate');
  const different = await intakeCall(db, uuid(), { name: 'Fictional Newcomer', first: '2026-12-07' });
  assert.equal(different.outcome, 'created');
  await as(db, pastor, 'pastor');
  assert.equal((await rows(db, 'select count(*)::int c from newcomer_followups'))[0].c, 2);
  assert.deepEqual((await rows(db, 'select reason from newcomer_registrations order by recorded_at, reason')).map(r => r.reason).sort(), ['same_name_first_visit', 'same_phone']);
  assert.equal((await rows(db, 'select linked_registrations from newcomer_followup_board() where id=$1', [first]))[0].linked_registrations, 2);
  // Permission given at a later intake opens the earlier plan instead of starting another.
  await as(db, intake, 'attendance');
  const quiet = uuid();
  await intakeCall(db, quiet, { name: 'Quiet Example', phone: '0700 000 0003', permission: false });
  const later = await intakeCall(db, uuid(), { name: 'Quiet Example', phone: '0700 000 0003', permission: true });
  assert.equal(later.outcome, 'duplicate');
  assert.equal(later.status, 'open');
  await as(db, pastor, 'pastor');
  assert.equal((await rows(db, 'select count(*)::int c from newcomer_checkpoints where followup_id=$1', [quiet]))[0].c, 3);
  await db.close();
});

test('attempts never complete; a contact completes its checkpoint and earlier ones', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const plan = uuid();
  await intakeCall(db, plan);
  await as(db, owner, 'evangelism');
  await assert.rejects(db.query("select newcomer_record($1,$2,'welcome','message_sent',null)", [uuid(), plan]), /unavailable/);
  await as(db, other, 'evangelism');
  await assert.rejects(db.query('select newcomer_assign($1,$2,$3,1)', [uuid(), plan, owner]), /Lead access/);
  await as(db, pastor, 'pastor');
  await db.query('select followup_lead_set($1,true)', [lead]);
  await as(db, lead, 'evangelism');
  const assign = uuid();
  await db.query('select newcomer_assign($1,$2,$3,1)', [assign, plan, owner]);
  await db.query('select newcomer_assign($1,$2,$3,1)', [assign, plan, owner]); // retry
  await as(db, owner, 'evangelism');
  assert.equal((await rows(db, 'select * from newcomer_followup_board()')).length, 1);
  const sent = uuid();
  await db.query("select newcomer_record($1,$2,'welcome','message_sent','Fictional note')", [sent, plan]);
  await db.query("select newcomer_record($1,$2,'welcome','message_sent','Fictional note')", [sent, plan]);
  assert.equal((await rows(db, "select completed_at from newcomer_checkpoints where step='welcome'"))[0].completed_at, null);
  await assert.rejects(db.query("select newcomer_record($1,$2,'call','reply_received',null)", [uuid(), plan]), /Choose what happened/);
  await db.query("select newcomer_record($1,$2,'call','call_answered',null)", [uuid(), plan]);
  const done = await rows(db, "select step, completed_at is not null as done from newcomer_checkpoints order by step");
  assert.deepEqual(Object.fromEntries(done.map(r => [r.step, r.done])), { call: true, visit: false, welcome: true });
  await assert.rejects(db.query("select newcomer_record($1,$2,'call','no_answer',null)", [uuid(), plan]), /already complete/);
  await db.query("select newcomer_record($1,$2,'visit','video_call',null)", [uuid(), plan]);
  // All three checkpoints done: the plan stays open as "Next step", not closed.
  assert.deepEqual((await rows(db, 'select status, closed_at from newcomer_followups'))[0], { status: 'next_step', closed_at: null });
  await assert.rejects(db.query('update newcomer_followup_events set note=null'));
  await db.exec('reset role');
  await assert.rejects(db.query('delete from newcomer_followup_events'), /kept as recorded/);
  await db.close();
});

test('no response needs three call attempts over 72 hours; Lead reviews and can reopen', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const plan = uuid();
  await intakeCall(db, plan);
  await as(db, pastor, 'pastor');
  await db.query('select newcomer_assign($1,$2,$3,1)', [uuid(), plan, owner]);
  await as(db, owner, 'evangelism');
  for (const outcome of ['no_answer', 'left_voicemail']) await db.query("select newcomer_record($1,$2,'call',$3,null)", [uuid(), plan, outcome]);
  await assert.rejects(db.query('select newcomer_close_no_response($1,$2,null)', [uuid(), plan]), /three call attempts/);
  await db.query("select newcomer_record($1,$2,'call','message_sent',null)", [uuid(), plan]);
  await assert.rejects(db.query('select newcomer_close_no_response($1,$2,null)', [uuid(), plan]), /three call attempts/);
  await age(db, plan, 73);
  await as(db, owner, 'evangelism');
  await db.query('select newcomer_close_no_response($1,$2,$3)', [uuid(), plan, 'Fictional closure note']);
  await assert.rejects(db.query('select newcomer_review($1,$2,$3,null,3)', [uuid(), plan, 'reopen']), /Lead access/);
  await as(db, media, 'media');
  assert.equal((await rows(db, 'select * from newcomer_followups')).length, 0);
  assert.equal((await rows(db, 'select * from newcomer_followup_events')).length, 0);
  await assert.rejects(db.query('select * from newcomer_attention()'), /Lead access/);
  await assert.rejects(db.query('select newcomer_followup_summary()'), /Staff access/);
  await as(db, intake, 'attendance');
  const summary = (await rows(db, 'select newcomer_followup_summary() s'))[0].s;
  assert.equal(summary.awaiting_review, 1);
  assert.equal((await rows(db, 'select * from newcomer_followup_events')).length, 0, 'HOD sees counts only');
  await as(db, pastor, 'pastor');
  await db.query('select followup_lead_set($1,true)', [lead]);
  await as(db, lead, 'evangelism');
  const attention = await rows(db, 'select reason, full_name from newcomer_attention()');
  assert.deepEqual(attention.map(r => r.reason), ['no_response_review']);
  const version = (await rows(db, 'select version from newcomer_followups'))[0].version;
  await assert.rejects(db.query("select newcomer_review($1,$2,'reopen',null,$3)", [uuid(), plan, version - 1]), /changed/);
  await db.query("select newcomer_review($1,$2,'reopen','Try once more',$3)", [uuid(), plan, version]);
  const reopened = await rows(db, "select status, (select count(*)::int from newcomer_checkpoints where followup_id=$1 and due_at>now()) as fresh from newcomer_followups", [plan]);
  assert.equal(reopened[0].status, 'open');
  assert.equal(reopened[0].fresh, 3);
  // The attempt count starts again after a reopen.
  await as(db, owner, 'evangelism');
  assert.equal((await rows(db, 'select call_attempts from newcomer_followup_board()'))[0].call_attempts, 0);
  await as(db, lead, 'evangelism');
  const entries = (await rows(db, 'select entry from newcomer_followup_events order by occurred_at')).map(r => r.entry);
  assert.ok(entries.includes('closed_no_response') && entries.includes('reopened'));
  await db.close();
});

test('overdue checkpoints reach the Pastor attention list; anonymous calls are denied', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const plan = uuid();
  await intakeCall(db, plan);
  await age(db, plan, 37);
  await as(db, pastor, 'pastor');
  const attention = (await rows(db, 'select reason from newcomer_attention() order by reason')).map(r => r.reason);
  assert.deepEqual(attention, ['overdue_call', 'overdue_welcome']);
  await as(db, null, null, 'anon');
  await assert.rejects(db.query('select * from newcomer_followups'));
  await assert.rejects(intakeCall(db, uuid()));
  await as(db, null, null);
  await assert.rejects(intakeCall(db, uuid()), /access required/);
  await as(db, media, 'media');
  await assert.rejects(intakeCall(db, uuid()), /access required/);
  await db.close();
});

const lagosDay = async (db, days) => (await rows(db, "select ((now() at time zone 'Africa/Lagos')::date + $1::int)::text as d", [days]))[0].d;
const setNext = (db, plan, action, detail, due, request = uuid()) =>
  db.query('select newcomer_set_next_step($1,$2,$3,$4,$5::date)', [request, plan, action, detail, due]);

test('next step: owner sets, replaces (history kept), marks done; non-owner is denied', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const plan = uuid();
  await intakeCall(db, plan);
  await as(db, pastor, 'pastor');
  await db.query('select newcomer_assign($1,$2,$3,1)', [uuid(), plan, owner]);
  const due = await lagosDay(db, 3);
  // Someone who is neither the follow-up person nor a Lead cannot set, finish or see it.
  await as(db, other, 'evangelism');
  await assert.rejects(setNext(db, plan, 'call_again', null, due), /unavailable/);
  await assert.rejects(db.query('select newcomer_next_step_done($1,$2,$3)', [uuid(), plan, 'Fictional']), /unavailable/);
  assert.equal((await rows(db, 'select * from newcomer_followup_board()')).length, 0);
  await as(db, intake, 'attendance');
  await assert.rejects(setNext(db, plan, 'call_again', null, due), /unavailable/);
  await as(db, null, null, 'anon');
  await assert.rejects(setNext(db, plan, 'call_again', null, due));
  // The owner sets one while logging a checkpoint, in the same save.
  await as(db, owner, 'evangelism');
  await db.query("select newcomer_record($1,$2,'welcome','message_sent',null,'call_again','Ask about Sunday',$3::date)", [uuid(), plan, due]);
  let row = (await rows(db, "select next_action, next_detail, to_char(next_due_at at time zone 'Africa/Lagos','YYYY-MM-DD HH24:MI') as due from newcomer_followups"))[0];
  assert.deepEqual(row, { next_action: 'call_again', next_detail: 'Ask about Sunday', due: `${due} 23:59` });
  // Bad input: past date, too far ahead, detail over 140, Other without text, a date with no step.
  await assert.rejects(setNext(db, plan, 'visit', null, await lagosDay(db, -1)), /90 days/);
  await assert.rejects(setNext(db, plan, 'visit', null, await lagosDay(db, 91)), /90 days/);
  await assert.rejects(setNext(db, plan, 'visit', 'x'.repeat(141), due), /90 days/);
  await assert.rejects(setNext(db, plan, 'other', '  ', due), /90 days/);
  await assert.rejects(setNext(db, plan, 'pray', null, due), /90 days/);
  await assert.rejects(db.query("select newcomer_record($1,$2,'welcome','no_answer',null,null,null,$3::date)", [uuid(), plan, due]), /90 days/);
  assert.equal((await rows(db, "select count(*)::int c from newcomer_followup_events where entry='attempt'"))[0].c, 1, 'a rejected next step rolls back its attempt');
  // Standalone replace keeps one open step and writes the old one to history. A retry does not double it.
  const replace = uuid(), later = await lagosDay(db, 7);
  await setNext(db, plan, 'invite_service', null, later, replace);
  await setNext(db, plan, 'invite_service', null, later, replace);
  row = (await rows(db, 'select next_action, next_detail from newcomer_followups'))[0];
  assert.deepEqual(row, { next_action: 'invite_service', next_detail: null });
  const trail = await rows(db, "select entry, next_action, note from newcomer_followup_events where entry like 'next_step%' order by occurred_at, entry");
  assert.deepEqual(trail.map(e => [e.entry, e.next_action]), [['next_step_set', 'call_again'], ['next_step_replaced', 'call_again'], ['next_step_set', 'invite_service']]);
  // Done needs an outcome note; while checkpoints remain the plan stays open.
  await assert.rejects(db.query('select newcomer_next_step_done($1,$2,$3)', [uuid(), plan, ' ']), /what happened/);
  const done = uuid();
  await db.query('select newcomer_next_step_done($1,$2,$3)', [done, plan, 'Fictional: said they will come']);
  await db.query('select newcomer_next_step_done($1,$2,$3)', [done, plan, 'Fictional: said they will come']); // retry
  row = (await rows(db, 'select status, next_action from newcomer_followups'))[0];
  assert.deepEqual(row, { status: 'open', next_action: null });
  await assert.rejects(db.query('select newcomer_next_step_done($1,$2,$3)', [uuid(), plan, 'Again']), /no open next step/);
  assert.equal((await rows(db, "select count(*)::int c from newcomer_followup_events where entry='next_step_done'"))[0].c, 1);
  // A Lead can set one too.
  await as(db, pastor, 'pastor');
  await db.query('select followup_lead_set($1,true)', [lead]);
  await as(db, lead, 'evangelism');
  await setNext(db, plan, 'visit', null, due);
  await db.exec('reset role');
  await assert.rejects(db.query("update newcomer_followup_events set note='changed' where entry='next_step_done'"), /kept as recorded/);
  await db.close();
});

test('next step after the checkpoints: done with none after it completes; overdue reaches attention', { skip: !enabled }, async () => {
  const db = await setup();
  await as(db, intake, 'attendance');
  const plan = uuid(), second = uuid();
  await intakeCall(db, plan);
  await intakeCall(db, second, { name: 'Second Fiction', phone: '0700 000 0009' });
  await as(db, pastor, 'pastor');
  await db.query('select newcomer_assign($1,$2,$3,1)', [uuid(), plan, owner]);
  await db.query('select newcomer_assign($1,$2,$3,1)', [uuid(), second, owner]);
  await as(db, owner, 'evangelism');
  const due = await lagosDay(db, 2);
  for (const id of [plan, second]) await db.query("select newcomer_record($1,$2,'visit','visit_made',null)", [uuid(), id]);
  assert.deepEqual((await rows(db, 'select distinct status from newcomer_followups')).map(r => r.status), ['next_step']);
  await db.query("select newcomer_record($1,$2,'visit','visit_made',null)", [uuid(), plan]).then(() => assert.fail('closed checkpoint'), e => assert.match(e.message, /closed/));
  await setNext(db, plan, 'invite_foundation_school', null, due);
  await setNext(db, second, 'invite_department', 'Choir', due);
  // Overdue after its date: the next step counts in Needs attention and in the overdue count.
  await age(db, plan, 24 * 3);
  await as(db, pastor, 'pastor');
  const attention = await rows(db, 'select followup_id, reason from newcomer_attention()');
  assert.deepEqual(attention, [{ followup_id: plan, reason: 'overdue_next_step' }]);
  await as(db, intake, 'attendance');
  const summary = (await rows(db, 'select newcomer_followup_summary() s'))[0].s;
  assert.equal(summary.open, 2); assert.equal(summary.overdue, 1);
  await as(db, owner, 'evangelism');
  const board = await rows(db, 'select id, status, next_action, next_due_at < now() as late from newcomer_followup_board() order by full_name');
  assert.deepEqual(board.map(r => [r.status, r.next_action, r.late]), [['next_step', 'invite_foundation_school', true], ['next_step', 'invite_department', false]]);
  // Done and the following step in one save keeps the plan open; done with nothing after it completes it.
  await db.query("select newcomer_next_step_done($1,$2,$3,'call_again',null,$4::date)", [uuid(), plan, 'Fictional: enrolled interest', due]);
  assert.deepEqual((await rows(db, 'select status, next_action from newcomer_followups where id=$1', [plan]))[0], { status: 'next_step', next_action: 'call_again' });
  await db.query('select newcomer_next_step_done($1,$2,$3)', [uuid(), plan, 'Fictional: attending now']);
  const closed = (await rows(db, 'select status, closed_at is not null as closed, next_action from newcomer_followups where id=$1', [plan]))[0];
  assert.deepEqual(closed, { status: 'completed', closed: true, next_action: null });
  // Owner cannot hand on; the Lead can, with a reason, once the checkpoints are complete.
  const version = (await rows(db, 'select version from newcomer_followups where id=$1', [second]))[0].version;
  await assert.rejects(db.query("select newcomer_hand_on($1,$2,'foundation_school',null,$3)", [uuid(), second, version]), /Lead access/);
  await as(db, pastor, 'pastor');
  await db.query('select followup_lead_set($1,true)', [lead]);
  await as(db, lead, 'evangelism');
  await assert.rejects(db.query("select newcomer_hand_on($1,$2,'elsewhere',null,$3)", [uuid(), second, version]), /handed on/);
  await assert.rejects(db.query("select newcomer_hand_on($1,$2,'department',null,$3)", [uuid(), second, version - 1]), /changed/);
  const hand = uuid();
  await db.query("select newcomer_hand_on($1,$2,'department','Fictional: joined the choir',$3)", [hand, second, version]);
  await db.query("select newcomer_hand_on($1,$2,'department','Fictional: joined the choir',$3)", [hand, second, version]); // retry
  const handed = (await rows(db, 'select status, handoff_reason, closed_at is not null as closed, next_action from newcomer_followups where id=$1', [second]))[0];
  assert.deepEqual(handed, { status: 'handed_on', handoff_reason: 'department', closed: true, next_action: null });
  await as(db, owner, 'evangelism');
  await assert.rejects(setNext(db, second, 'call_again', null, due), /closed/);
  // Hand on is only for plans past the three checkpoints.
  await as(db, intake, 'attendance');
  const early = uuid();
  await intakeCall(db, early, { name: 'Early Fiction', phone: '0700 000 0010' });
  await as(db, lead, 'evangelism');
  await assert.rejects(db.query("select newcomer_hand_on($1,$2,'foundation_school',null,1)", [uuid(), early]), /three checkpoints/);
  // Closing as No response clears an open next step; the No response flow is otherwise unchanged.
  await db.query('select newcomer_assign($1,$2,$3,1)', [uuid(), early, owner]);
  await as(db, owner, 'evangelism');
  await setNext(db, early, 'call_again', null, due);
  for (let i = 0; i < 3; i++) await db.query("select newcomer_record($1,$2,'call','no_answer',null)", [uuid(), early]);
  await age(db, early, 73);
  await as(db, owner, 'evangelism');
  await db.query('select newcomer_close_no_response($1,$2,null)', [uuid(), early]);
  assert.deepEqual((await rows(db, 'select status, next_action from newcomer_followups where id=$1', [early]))[0], { status: 'no_response', next_action: null });
  await db.close();
});

test('help rules: every earlier topic rule is kept verbatim', () => {
  const original = readFileSync(new URL('../../supabase/migrations/20261203004958_scoped_training_help.sql', import.meta.url), 'utf8');
  const block = text => text.slice(text.indexOf('training_private.help_allowed(topic text)'), text.indexOf('$$;', text.indexOf('training_private.help_allowed(topic text)')));
  const before = block(original).split('\n').filter(line => line.trim().startsWith('when'));
  const after = block(migration).split('\n').filter(line => line.trim().startsWith('when'));
  for (const line of before) assert.ok(after.includes(line), line.trim());
  assert.equal(after.length, before.length + 1);
  assert.ok(after.some(line => line.includes("'newcomer-followup'")));
});
