// Display-only time lines: Lagos stays primary; Germany and Winnipeg follow their own daylight saving.
import test from 'node:test';
import assert from 'node:assert/strict';
import {lagosInstant,lagosTime,otherPlacesLine,serviceOtherPlaces} from '../../src/lib/pulse/time.ts';

test('a Lagos service time becomes the right instant',()=>{
 assert.equal(lagosInstant('2026-12-13','16:00').toISOString(),'2026-12-13T15:00:00.000Z');
 assert.equal(lagosInstant('2026-12-13','16:00:00').toISOString(),'2026-12-13T15:00:00.000Z');
 assert.equal(lagosInstant('bad','16:00'),null);
 assert.equal(lagosInstant('2026-12-13',''),null);
});
test('Lagos time is shown in 12h or 24h',()=>{
 const at=new Date('2026-12-13T15:00:00Z');
 assert.equal(lagosTime(at),'4:00 PM');
 assert.equal(lagosTime(at,'24h'),'16:00');
});
test('Germany follows summer time and Winnipeg is computed by the time-zone database',()=>{
 const winter=new Date('2026-12-13T15:00:00Z'),summer=new Date('2026-07-12T15:00:00Z');
 assert.match(otherPlacesLine(winter),/^4:00 PM Germany · \d{1,2}:00 AM Winnipeg$/);
 assert.match(otherPlacesLine(summer),/^5:00 PM Germany · \d{1,2}:00 AM Winnipeg$/);
 // Winnipeg's offset comes from Intl, never a fixed number in our code.
 const expected=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Winnipeg'}).format(winter);
 assert.ok(otherPlacesLine(winter).endsWith(expected+' Winnipeg'));
});
test('a different calendar day adds the weekday',()=>{
 // 1:00 AM Sunday in Lagos is Saturday evening in Winnipeg.
 assert.match(serviceOtherPlaces('2026-12-13','01:00','12h'),/^1:00 AM Germany · \d{1,2}:00 PM Sat Winnipeg$/);
});
test('missing values give an empty line',()=>{
 assert.equal(otherPlacesLine(null),'');
 assert.equal(serviceOtherPlaces('','',),'');
 assert.equal(serviceOtherPlaces('2026-12-13','16:00'),'16:00 Germany · '+new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Winnipeg'}).format(new Date('2026-12-13T15:00:00Z'))+' Winnipeg');
});
