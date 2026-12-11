import assert from 'node:assert/strict';
import test from 'node:test';
import {watInput,watInstant,counts,fundingLabel} from '../../src/lib/preparation/model.ts';
test('Lagos deadlines roundtrip across UTC dates, rejecting invalid dates',()=>{
 assert.equal(watInstant('2027-01-01T00:30'),'2026-12-31T23:30:00.000Z');
 assert.equal(watInput('2026-12-31T23:30:00Z'),'2027-01-01T00:30');
 assert.throws(()=>watInstant('2026-02-30T08:00'));assert.throws(()=>watInstant('2026-12-06T24:00'));assert.throws(()=>watInstant('garbage'));
});
test('visible actual duties determine counts; cancelled duties are excluded',()=>{
 assert.deepEqual(counts([{status:'done',response:'accepted',cancelled:false,funding:{settled:false}},{status:'blocked',response:'pending',cancelled:false,funding:null},{status:'done',response:'accepted',cancelled:true,funding:null}]),{total:2,done:1,waiting:1,blocked:1,unsettled:1});
});
test('advance, receipt and ledger settlement remain distinct',()=>{
 assert.equal(fundingLabel(null),'No funding requested');
 assert.match(fundingLabel({released:true,receipt_submitted:false,settled:false}),/Advance released/);
 assert.match(fundingLabel({released:true,receipt_submitted:true,settled:false}),/Treasury review/);
 assert.equal(fundingLabel({settled:true}),'Expense settled');
});
test('cancelling a duty does not hide its outstanding advance',()=>{
 const duty={status:'todo',response:'accepted',cancelled:true,funding:{released:true,settled:false,expense_status:'approved',expense_id:'fictional'}};
 assert.equal(counts([duty]).unsettled,1);
 assert.equal(counts([{...duty,funding:{released:false,settled:false,expense_id:null}}]).unsettled,0);
});
