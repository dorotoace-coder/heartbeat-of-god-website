import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/site-health.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,AbortController,setTimeout,clearTimeout});
const {checkSiteHealth}=exports;
assert.equal(await checkSiteHealth(()=>Promise.resolve({error:null})),true);
assert.equal(await checkSiteHealth(()=>Promise.resolve({error:{message:'private diagnostic'}})),false);
assert.equal(await checkSiteHealth(()=>Promise.reject(Error('offline'))),false);
let signal;assert.equal(await checkSiteHealth(s=>{signal=s;return new Promise(()=>{});},5),false);assert.ok(signal.aborted);
console.log('PASS health probe: success, database error, rejection, timeout and cancellation');
