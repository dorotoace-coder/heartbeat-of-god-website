import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watInput,watInstant,publicMeeting,scheduleLabel} from '../../src/lib/liveSchedule.ts';
test('WAT local input roundtrips across UTC dates and leap years',()=>{
 for(const value of ['2026-12-06T00:15','2026-12-06T09:00','2028-02-29T23:59'])assert.equal(watInput(watInstant(value)),value);
 assert.equal(watInstant('2026-12-06T09:00'),'2026-12-06T08:00:00.000Z');
 assert.equal(watInput(null),'');assert.equal(watInstant(''),null);
 for(const value of ['2026-02-30T09:00','2026-12-06T25:00','not a date'])assert.throws(()=>watInstant(value));
 assert.match(scheduleLabel('2026-12-06T08:00:00Z'),/9:00.*WAT/);
});
test('public projection keeps only public welcome metadata',()=>{
 const result=publicMeeting({title:'Sunday service',status:'upcoming',starts_at:'bad',opens_at:null,invitation_url:'PRIVATE',audience:'restricted'});
 assert.deepEqual(result,{title:'Sunday service',status:'upcoming',starts_at:null,opens_at:null});
 assert.equal(JSON.stringify(result).includes('PRIVATE'),false);assert.equal(publicMeeting(null).status,'inactive');
});
