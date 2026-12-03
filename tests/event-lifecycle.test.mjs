import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eventPhase,registrationOpen,safeEventLink,venueInstant} from '../src/lib/events/lifecycle.ts';
const event={event_date:'2027-01-01T09:00:00+01:00',event_ends_at:'2027-01-01T12:00:00+01:00'};
test('event transitions at WAT boundaries, preserving a multi-hour live event',()=>{
 assert.equal(eventPhase(event,Date.parse('2027-01-01T07:59:59Z')),'upcoming');
 assert.equal(eventPhase(event,Date.parse('2027-01-01T08:00:00Z')),'live');
 assert.equal(eventPhase(event,Date.parse('2027-01-01T10:59:59Z')),'live');
 assert.equal(eventPhase(event,Date.parse('2027-01-01T11:00:00Z')),'past');
});
test('registration closes at its deadline even while an event continues',()=>{
 const e={...event,registration_closes_at:'2027-01-01T10:00:00+01:00'};
 assert.equal(registrationOpen(e,Date.parse('2027-01-01T08:59:59Z')),true);
 assert.equal(registrationOpen(e,Date.parse('2027-01-01T09:00:00Z')),false);
 assert.equal(registrationOpen(event,Date.parse('2027-01-01T08:00:00Z')),false);
});
test('missing finish falls back conservatively to start; malformed dates do not promote',()=>{
 assert.equal(eventPhase({event_date:event.event_date},Date.parse('2027-01-01T08:00:00Z')),'past');
 assert.equal(eventPhase({event_date:'broken'}),'unknown');
 assert.equal(registrationOpen({event_date:'broken'}),false);
 assert.equal(eventPhase({...event,event_ends_at:'2026-01-01T00:00:00Z'}),'unknown');
});
test('venue-local configured dates always mean Nigeria time',()=>{
 assert.equal(venueInstant('2027-01-01T09:00:00'),Date.parse('2027-01-01T08:00:00Z'));
});
test('recap and registration links reject unsafe navigation',()=>{
 for(const url of ['javascript:alert(1)','//evil.test','http://example.test','https://user:pass@example.test','/\\evil.test']) assert.equal(safeEventLink(url),null);
 assert.equal(safeEventLink('/media'),'/media');
 assert.equal(safeEventLink('https://example.test/recap'),'https://example.test/recap');
});
