import test from 'node:test';
import assert from 'node:assert/strict';
import {workerActions,pastorAttention,dutyLink} from '../../src/lib/preparation/model.ts';
const plan={id:'s',title:'Fictional service',service_date:'2027-01-10',service_time:'09:00:00',coordinator:'Fictional coordinator',cancelled:false,needs_review:false};
const duty={id:'a',service_id:'s',title:'Fictional duty',owner_id:'worker',backup_id:'backup',response:'pending',backup_response:'pending',due_at:'2027-01-09T08:00:00Z',status:'todo',cancelled:false,funding:null};
const state=(tasks=[duty],services=[plan])=>({actor:'worker',lead:true,services,tasks});
const now=Date.parse('2027-01-08T00:00:00Z');
test('personal actions exclude others even when the state includes managed duties',()=>{
 assert.deepEqual(workerActions(state([{...duty,owner_id:'other',backup_id:null}])),[]);
 assert.equal(workerActions({...state(),actor:'backup'})[0].kind,'reply');
 assert.equal(workerActions({...state([{...duty,backup_response:'accepted'}]),actor:'backup'})[0].kind,'backup');
});
test('receipts survive cancellation and completion; settled requests do not reappear',()=>{
 const t={...duty,cancelled:true,status:'done',funding:{released:true,receipt_submitted:false,settled:false}};
 assert.equal(workerActions(state([t],[{...plan,cancelled:true}]))[0].kind,'receipt');
 assert.equal(workerActions(state([{...t,funding:{...t.funding,settled:true}}])).length,0);
});
test('changed service prevents response prompts; declined duty waits for coordinator',()=>{
 assert.equal(workerActions(state([duty],[{...plan,needs_review:true}]))[0].kind,'review');
 assert.equal(workerActions(state([{...duty,response:'declined'}]))[0].kind,'cover');
 assert.equal(workerActions(state([{...duty,status:'done'}])).length,0);
});
test('Pastor attention is lead scoped and readiness requires completed duties',()=>{
 assert.deepEqual(pastorAttention({...state(),lead:false},now),[]);
 assert.equal(pastorAttention(state(),now)[0].status,'Needs attention');
 assert.equal(pastorAttention(state([{...duty,response:'accepted'}]),now)[0].status,'Needs attention');
 assert.equal(pastorAttention(state([{...duty,response:'accepted',status:'done'}]),now)[0].status,'Ready');
 assert.equal(pastorAttention(state([]),now)[0].status,'Not started');
 assert.equal(pastorAttention(state([], [{...plan,coordinator:null}]),now)[0].status,'Needs attention');
});
test('cover, overdue, blockers and cancelled outstanding advances are preserved',()=>{
 const summary=pastorAttention(state([{...duty,response:'declined',status:'blocked',due_at:'2027-01-07T00:00:00Z'}]),now)[0];
 assert.equal(summary.status,'Needs cover');assert.equal(summary.overdue.length,1);assert.equal(summary.blocked.length,1);
 const funding={released:true,settled:false,expense_status:'approved'};
 assert.equal(pastorAttention(state([{...duty,cancelled:true,funding}],[{...plan,cancelled:true}]),now)[0].funding.length,1);
 assert.equal(pastorAttention(state(),Date.parse('2027-01-11T00:00Z')).length,0);
});
test('cover is shown before ready services and deep links encode the identifiers',()=>{
 const s=state([{...duty,response:'accepted',status:'done'},{...duty,id:'b',service_id:'later',response:'declined'}],[plan,{...plan,id:'later',service_date:'2027-01-11'}]);
 assert.equal(pastorAttention(s,now)[0].plan.id,'later');
 assert.equal(dutyLink('s &','d/'),'/admin?view=preparation&service=s%20%26#duty-d%2F');
});
