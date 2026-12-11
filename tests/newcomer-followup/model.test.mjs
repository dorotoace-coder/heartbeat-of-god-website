// Fictional inputs only. Due-date maths, attempt versus contact, the no-response rule and duplicate matching.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkpointDueDates, checkpointState, nextCheckpoint, entryKind, completesCheckpoint, contactsFor,
  noResponseReady, phoneKey, nameKey, findDuplicate, myNewcomerActions, ministryDate, intakeMessage, newcomerRejection,
  nextStepDueAt, nextStepProblem, nextStepPromptDue, planDueAt, actionTitle, addDays, isActive,
} from '../../src/lib/followup/newcomer.ts';

const iso = date => date.toISOString();

test('due dates: 24h welcome, 36h call, visit by 23:59 WAT seven ministry days later', () => {
  const registered = new Date('2026-12-06T10:30:00Z'); // Sunday 11:30 WAT
  const due = checkpointDueDates(registered);
  assert.equal(iso(due.welcome), '2026-12-07T10:30:00.000Z');
  assert.equal(iso(due.call), '2026-12-07T22:30:00.000Z');
  assert.equal(iso(due.visit), '2026-12-13T22:59:00.000Z'); // 23:59 WAT on 13 Dec
});

test('due dates follow the Lagos calendar day, not UTC or the device clock', () => {
  // 23:30 UTC on 6 Dec is already 00:30 on 7 Dec in Lagos.
  const lateNight = new Date('2026-12-06T23:30:00Z');
  assert.equal(ministryDate(lateNight), '2026-12-07');
  assert.equal(iso(checkpointDueDates(lateNight).visit), '2026-12-14T22:59:00.000Z');
  // Month and year boundaries.
  assert.equal(iso(checkpointDueDates(new Date('2026-12-28T12:00:00Z')).visit), '2027-01-04T22:59:00.000Z');
});

test('checkpoint states: overdue by the instant, today by the Lagos date', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  assert.equal(checkpointState({ due_at: '2026-12-07T11:59:00Z', completed_at: null }, now), 'overdue');
  assert.equal(checkpointState({ due_at: '2026-12-07T22:30:00Z', completed_at: null }, now), 'today');
  assert.equal(checkpointState({ due_at: '2026-12-07T23:30:00Z', completed_at: null }, now), 'upcoming'); // 00:30 WAT next day
  assert.equal(checkpointState({ due_at: '2026-12-01T00:00:00Z', completed_at: '2026-12-02T00:00:00Z' }, now), 'done');
});

test('attempt versus contact: a message sent is an attempt; only a contact completes', () => {
  for (const outcome of ['no_answer', 'message_sent', 'left_voicemail']) {
    assert.equal(entryKind(outcome), 'attempt');
    for (const step of ['welcome', 'call', 'visit']) assert.equal(completesCheckpoint(step, outcome), false);
  }
  for (const outcome of ['call_answered', 'reply_received', 'visit_made', 'video_call']) assert.equal(entryKind(outcome), 'contact');
  assert.equal(completesCheckpoint('welcome', 'reply_received'), true);
  assert.equal(completesCheckpoint('call', 'reply_received'), false, 'a message reply is not a phone call');
  assert.equal(completesCheckpoint('call', 'call_answered'), true);
  assert.equal(completesCheckpoint('visit', 'call_answered'), false);
  assert.deepEqual(contactsFor('visit'), ['visit_made', 'video_call']);
});

const plan = (overrides = {}) => ({
  id: 'plan-a', full_name: 'Fictional Newcomer', phone: null, kind: 'first_timer', status: 'open', review_state: null,
  owner_id: 'owner-a', registered_at: '2026-12-06T10:30:00Z', closed_at: null, version: 1, linked_registrations: 0,
  call_attempts: 0, first_call_attempt: null,
  next_action: null, next_detail: null, next_due_at: null, next_set_at: null, handoff_reason: null,
  checkpoints: [
    { step: 'welcome', due_at: '2026-12-07T10:30:00Z', completed_at: null, attempts: 0 },
    { step: 'call', due_at: '2026-12-07T22:30:00Z', completed_at: null, attempts: 0 },
    { step: 'visit', due_at: '2026-12-13T22:59:00Z', completed_at: null, attempts: 0 },
  ], ...overrides,
});

test('no response: three call attempts over about 72 hours, and only while the call is unanswered', () => {
  const first = '2026-12-07T09:00:00Z';
  assert.equal(noResponseReady(plan({ call_attempts: 2, first_call_attempt: first }), new Date('2026-12-12T00:00:00Z')).ready, false);
  const early = noResponseReady(plan({ call_attempts: 3, first_call_attempt: first }), new Date('2026-12-09T09:00:00Z'));
  assert.equal(early.ready, false);
  assert.match(early.reason, /about 24 hours/);
  assert.equal(noResponseReady(plan({ call_attempts: 3, first_call_attempt: first }), new Date('2026-12-10T09:00:00Z')).ready, true);
  const answered = plan({ call_attempts: 3, first_call_attempt: first });
  answered.checkpoints[1] = { ...answered.checkpoints[1], completed_at: '2026-12-08T00:00:00Z' };
  assert.equal(noResponseReady(answered, new Date('2026-12-11T00:00:00Z')).ready, false);
  assert.equal(noResponseReady(plan({ status: 'no_response', call_attempts: 5, first_call_attempt: first }), new Date('2026-12-20T00:00:00Z')).ready, false);
});

test('duplicates: normalised phone, or same name and first visit date', () => {
  assert.equal(phoneKey('+234 803 000 0002'), phoneKey('0803-000-0002'));
  assert.equal(phoneKey('(204) 000-0000x'), '2040000000'); // public-safe-ok: fictional
  assert.equal(phoneKey('12345'), null);
  assert.equal(nameKey('  Ada   EXAMPLE '), 'ada example');
  const existing = [
    { id: 'b', name: 'Ada Example', phone: '08030000002', first_visit: '2026-12-06', registered_at: '2026-12-06T10:00:00Z' },
    { id: 'a', name: 'Other Example', phone: null, first_visit: '2026-12-06', registered_at: '2026-12-01T10:00:00Z' },
  ];
  assert.deepEqual(findDuplicate({ name: 'Different', phone: '+2348030000002', first_visit: null }, existing)?.match.id, 'b');
  assert.equal(findDuplicate({ name: 'Different', phone: '+2348030000002', first_visit: null }, existing)?.reason, 'same_phone');
  const byName = findDuplicate({ name: 'ada  example', phone: null, first_visit: '2026-12-06' }, existing);
  assert.equal(byName?.match.id, 'b'); assert.equal(byName?.reason, 'same_name_first_visit');
  assert.equal(findDuplicate({ name: 'Ada Example', phone: null, first_visit: '2026-12-07' }, existing), null);
  assert.equal(findDuplicate({ name: 'Ada Example', phone: null, first_visit: null }, existing), null, 'name alone is not enough');
  assert.equal(findDuplicate({ name: 'New Person', phone: '12', first_visit: null }, existing), null);
});

test('my next action lists only open plans I own, soonest checkpoint first', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  const mine = plan();
  const later = plan({ id: 'plan-b', checkpoints: plan().checkpoints.map(c => ({ ...c, due_at: '2026-12-20T00:00:00Z' })) });
  const notMine = plan({ id: 'plan-c', owner_id: 'owner-b' });
  const closed = plan({ id: 'plan-d', status: 'completed', closed_at: '2026-12-07T00:00:00Z' });
  const actions = myNewcomerActions([later, notMine, closed, mine], 'owner-a', now);
  assert.deepEqual(actions.map(a => a.plan.id), ['plan-a', 'plan-b']);
  assert.equal(actions[0].checkpoint.step, 'welcome');
  assert.equal(actions[0].state, 'overdue');
  assert.deepEqual(myNewcomerActions([mine], null, now), []);
  const welcomed = plan({ checkpoints: plan().checkpoints.map(c => c.step === 'welcome' ? { ...c, completed_at: '2026-12-07T08:00:00Z' } : c) });
  assert.equal(nextCheckpoint(welcomed)?.step, 'call');
});

test('next step: due 23:59 Lagos time on its date, from today up to 90 days, short detail', () => {
  assert.equal(nextStepDueAt('2026-12-14').toISOString(), '2026-12-14T22:59:00.000Z');
  assert.equal(nextStepDueAt('2027-01-01').toISOString(), '2027-01-01T22:59:00.000Z');
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  // 23:30 UTC on 6 Dec is already 7 Dec in Lagos, so 6 Dec is in the past.
  const now = new Date('2026-12-06T23:30:00Z');
  assert.equal(nextStepProblem({ action: 'call_again', detail: '', due: '2026-12-07' }, now), null);
  assert.match(nextStepProblem({ action: 'call_again', detail: '', due: '2026-12-06' }, now), /from today/);
  assert.equal(nextStepProblem({ action: 'visit', detail: '', due: addDays('2026-12-07', 90) }, now), null);
  assert.match(nextStepProblem({ action: 'visit', detail: '', due: addDays('2026-12-07', 91) }, now), /90 days/);
  assert.match(nextStepProblem({ action: '', detail: '', due: '2026-12-08' }, now), /Choose a next step/);
  assert.match(nextStepProblem({ action: 'other', detail: '  ', due: '2026-12-08' }, now), /Say what/);
  assert.match(nextStepProblem({ action: 'invite_department', detail: 'x'.repeat(141), due: '2026-12-08' }, now), /140/);
  assert.equal(nextStepProblem({ action: 'invite_department', detail: 'x'.repeat(140), due: '2026-12-08' }, now), null);
});

test('my next action orders next steps with checkpoints by due time', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  // Plan A: welcome overdue (10:30Z today); next step due 23:59 WAT yesterday (overdue, earlier).
  const a = plan({ next_action: 'call_again', next_due_at: '2026-12-06T22:59:00Z', next_set_at: '2026-12-06T09:00:00Z' });
  // Plan B: all checkpoints done; next step due later this week.
  const doneAll = plan().checkpoints.map(c => ({ ...c, completed_at: '2026-12-07T08:00:00Z' }));
  const b = plan({ id: 'plan-b', status: 'next_step', checkpoints: doneAll, next_action: 'invite_foundation_school', next_due_at: '2026-12-10T22:59:00Z', next_set_at: '2026-12-07T08:00:00Z' });
  // Plan C: all checkpoints done, no next step yet: prompt due by the end of that Lagos day.
  const c = plan({ id: 'plan-c', status: 'next_step', checkpoints: doneAll });
  const handed = plan({ id: 'plan-d', status: 'handed_on', handoff_reason: 'foundation_school', closed_at: '2026-12-07T09:00:00Z', checkpoints: doneAll });
  const actions = myNewcomerActions([b, c, handed, a], 'owner-a', now);
  assert.deepEqual(actions.map(x => [x.plan.id, x.kind, x.state]), [
    ['plan-a', 'next_step', 'overdue'], ['plan-a', 'checkpoint', 'overdue'],
    ['plan-c', 'set_next_step', 'today'], ['plan-b', 'next_step', 'upcoming'],
  ]);
  assert.equal(actionTitle(actions[0]), 'Call again · Fictional Newcomer');
  assert.equal(actionTitle(actions[2]), 'Set the next step for Fictional Newcomer');
  assert.equal(nextStepPromptDue(c), '2026-12-07T22:59:00.000Z');
  assert.equal(nextStepPromptDue(b), null);
  assert.equal(planDueAt(a), '2026-12-06T22:59:00Z');
  assert.equal(planDueAt(b), '2026-12-10T22:59:00Z');
  assert.equal(planDueAt(handed), null);
  assert.equal(isActive(b), true); assert.equal(isActive(handed), false);
  assert.deepEqual(myNewcomerActions([b], 'owner-b', now), [], 'only the named follow-up person sees it');
});

test('worker messages stay operational', () => {
  assert.match(intakeMessage({ outcome: 'no_permission' }), /No contact permission/);
  assert.match(intakeMessage({ outcome: 'duplicate', registered_on: '2026-12-06', status: 'open' }), /already registered on 2026-12-06/);
  assert.match(intakeMessage({ outcome: 'created' }), /within 24 hours/);
  assert.equal(newcomerRejection('HB056'), 'No response can be recorded after three call attempts over about 72 hours.');
  assert.equal(newcomerRejection('XX000'), null);
  assert.match(newcomerRejection('HB057'), /no open next step/);
  assert.match(newcomerRejection('HB058'), /90 days/);
  assert.match(newcomerRejection('HB059'), /three checkpoints/);
});
