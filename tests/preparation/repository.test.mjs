import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const model={};vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/preparation/model.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:model,Error,Number,Date,Set});
function load(reply,timeout=false){const calls=[],exports={};vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/preparation/repository.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,AbortController,Error,Number,setTimeout:(fn,delay)=>setTimeout(fn,timeout?5:delay),clearTimeout,require:(name)=>name==='./model'?model:({supabase:{rpc:(name,args)=>{calls.push({name,args});return {abortSignal:signal=>timeout?new Promise((resolve)=>signal.addEventListener('abort',()=>resolve({data:null,error:{message:'Timed out'}}))):Promise.resolve(reply)};}}})});return {...exports,calls};}
test('a save needs the expected record and version, not just HTTP success',async()=>{
 const args={p_target:'fictional',p_version:2};const good=load({data:{id:'fictional',version:3},error:null});await good.savePreparation(args,'same-key');assert.equal(good.calls[0].args.p_request,'same-key');
 for(const data of [null,{}, {id:'other',version:3},{id:'fictional',version:2}])await assert.rejects(()=>load({data,error:null}).savePreparation(args,'same-key'),/could not be confirmed/);
});
test('stale, revoked and deadline failures remain actionable errors',async()=>{
 await assert.rejects(()=>load({data:null,error:{code:'40001'}}).savePreparation({p_target:'a',p_version:1},'key'),/Refresh/);
 await assert.rejects(()=>load({data:null,error:{code:'42501',message:'Assignment required'}}).loadPreparation(),/Assignment required/);
 await assert.rejects(()=>load(null,true).loadPreparation(),/Timed out/);
});
test('empty/invalid payloads cannot become a false loaded or expense-linked state',async()=>{
 await assert.rejects(()=>load({data:[],error:null}).loadPreparation(),/could not load/);
 await assert.rejects(()=>load({data:{id:'wrong',version:1},error:null}).createExpense({p_task:'right',p_version:0},'key'),/could not be confirmed/);
});
test('service choices are chronological and invalid records cannot render a broken selector',async()=>{
 const service=(id,date)=>({id,title:'Fictional service',service_date:date,service_time:'09:00:00',coordinator:null,version:0,cancelled:false,needs_review:false,can_manage:false});
 const data={actor:'worker',lead:false,finance:false,churches:[],expense_options:[],services:[service('later','2027-02-01'),service('earlier','2027-01-01')],tasks:[]};
 assert.equal((await load({data,error:null}).loadPreparation()).services[0].id,'earlier');
 assert.equal(data.services[0].id,'later');
 await assert.rejects(()=>load({data:{...data,services:[{id:'broken'}]},error:null}).loadPreparation(),/could not load/);
});
