// Fictional people and accounts only. Runs the newcomer follow-up migration in an
// in-memory PostgreSQL (PGlite) with minimal stand-ins for the tables it builds on.
// Set PGLITE_MODULE to an installed @electric-sql/pglite entrypoint; skipped otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../../supabase/migrations/20261211134700_newcomer_followup.sql', import.meta.url), 'utf8');
const enabled = !!process.env.PGLITE_MODULE;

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
  await db.query(`update newcomer_followups set registered_at=registered_at-make_interval(hours=>$2) where id=$1`, [plan, hours]);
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
  assert.equal((await rows(db, 'select status from newcomer_followups'))[0].status, 'completed');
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

test('help rules: every earlier topic rule is kept verbatim', () => {
  const original = readFileSync(new URL('../../supabase/migrations/20261203004958_scoped_training_help.sql', import.meta.url), 'utf8');
  const block = text => text.slice(text.indexOf('training_private.help_allowed(topic text)'), text.indexOf('$$;', text.indexOf('training_private.help_allowed(topic text)')));
  const before = block(original).split('\n').filter(line => line.trim().startsWith('when'));
  const after = block(migration).split('\n').filter(line => line.trim().startsWith('when'));
  for (const line of before) assert.ok(after.includes(line), line.trim());
  assert.equal(after.length, before.length + 1);
  assert.ok(after.some(line => line.includes("'newcomer-followup'")));
});
