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

test('malformed snapshots fail closed instead of crashing fields or showing false readiness',async()=>{
 const {validPreparationState}=await import('../../src/lib/preparation/model.ts');
 const plan={id:'service',title:'Fictional service',service_date:'2027-01-10',service_time:'09:00:00',coordinator:null,version:0,cancelled:false,needs_review:false,can_manage:true};
 const task={id:'duty',service_id:'service',title:'Fictional duty',category:'people',owner_id:'worker',owner:null,backup_id:null,backup:null,due_at:'2027-01-09T08:00:00Z',arrival_at:null,response:'pending',backup_response:'pending',status:'todo',note:'',cancelled:false,version:1,funding:null};
 const snapshot={actor:'worker',lead:false,finance:false,churches:[],expense_options:[],services:[plan],tasks:[task]};
 assert.equal(validPreparationState(snapshot),true);
 for(const invalid of [
  {...snapshot,lead:'true'}, {...snapshot,services:[{...plan,service_date:'2027-02-30'}]},
  {...snapshot,services:[{...plan,service_time:null}]}, {...snapshot,services:[plan,plan]},
  {...snapshot,tasks:[{...task,due_at:'invalid'}]}, {...snapshot,tasks:[{...task,funding:{amount:-1}}]},
  {...snapshot,tasks:[{...task,status:'unknown'}]}, {...snapshot,expense_options:[{}]},
 ])assert.equal(validPreparationState(invalid),false);
});
test('account and connection errors name the actual form and preserve a recovery step',async()=>{
 const {preparationError}=await import('../../src/lib/preparation/model.ts');
 assert.match(preparationError('plan',Error('Use an existing verified login email')),/Coordinator not saved/);
 assert.match(preparationError('save_task',Error('Use an existing verified login email')),/Duty not saved/);
 assert.match(preparationError('receipt',Error('Failed to fetch')),/entries are still here/);
});

test('default service is the next actual WAT occurrence, not an earlier time today',async()=>{
 const {nextServiceId}=await import('../../src/lib/preparation/model.ts');
 const s=(id,time,cancelled=false)=>({id,service_date:'2027-01-10',service_time:time,cancelled});
 const services=[s('early','08:00:00'),s('later','18:00:00'),s('cancelled','12:00:00',true)];
 assert.equal(nextServiceId(services,Date.parse('2027-01-10T10:00:00+01:00')),'later');
 assert.equal(nextServiceId(services,Date.parse('2027-01-10T20:00:00+01:00')),'later');
 assert.equal(nextServiceId([],Date.now()),'');
});
