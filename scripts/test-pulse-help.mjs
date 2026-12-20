import '../tests/pulse-home/help.test.mjs';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const require = createRequire(import.meta.url);
const output = file=>ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const library={};runInNewContext(output('src/lib/help/self-service.ts'),{exports:library,require});
const menu={};runInNewContext(output('src/lib/pulse/menu.ts'),{exports:menu,require});
assert.ok(!existsSync('public/help'), 'Department materials must stay outside public assets');
const media={id:'media',title:'Media uploads',where:'Media',summary:'Upload files',steps:['Choose a file'],recovery:'Retry this upload',confirmation:'Saved'};
assert.equal(library.helpAnswer('media upload failed',[media],'media').answer,media.recovery);
assert.equal(library.helpAnswer('my password expired',[]).guide.id,'signin');
assert.equal(library.helpAnswer('treasury', [media]).guide,null);
assert.ok(library.helpAnswer("couldn't save",[],null).answer.includes('before retrying'));
const helpSource=readFileSync('src/components/admin/PulseHelp.tsx','utf8');
assert.ok(helpSource.includes('controls playsInline preload="none"') && helpSource.includes('kind="captions"'));
assert.ok(!helpSource.includes('autoPlay') && !helpSource.includes('href="/help/'));
// Exercise rendered route states without connecting to any account or database.
function render(workspace,ready,view){
 let call=0;const state=[workspace,[],ready,'',false];
 const hooks={...React,useState:()=>[state[call++],()=>{}],useEffect:()=>{}};
 // Routing lives in StaffWorkspace; the admin page only wraps it in Suspense.
 const page={};
 runInNewContext(output('src/components/admin/StaffWorkspace.tsx'),{exports:page,require:(name)=>{
  if(name==='react')return hooks;
  if(name==='next/navigation')return {useSearchParams:()=>({get:()=>view})};
  if(name==='@/lib/workspace-brand')return {workspaceBrand:{name:'HBG Pulse OS'}};
  if(name==='@/lib/supabase')return {supabase:{}};
  if(name==='@/lib/pulse/menu')return menu;
  if(name==='@/lib/people/useAccessFlags')return {useAccessFlags:()=>({treasurySeat:null,pastoralAssignment:false})};
  if(name.startsWith('@/components/')||name.startsWith('./')){
   const marker=name.split('/').at(-1);
   return {__esModule:true,default:()=>React.createElement('div',{'data-component':marker})};
  }
  return require(name);
 }});
 return renderToStaticMarkup(React.createElement(page.default,{marriagesEnabled:false}));
}
// The admin page must keep delegating to StaffWorkspace, or the checks below test the wrong file.
const adminPage=readFileSync('src/app/admin/page.tsx','utf8');
assert.ok(/import StaffWorkspace from '@\/components\/admin\/StaffWorkspace'/.test(adminPage)&&adminPage.includes('<StaffWorkspace '),'Admin page no longer renders StaffWorkspace');
assert.ok(!render(null,false,'help').includes('data-component="PulseHelp"'),'Help rendered before identity was ready');
for(const workspace of [null,'pastor','media','school','attendance','treasury','evangelism']){
 const html=render(workspace,true,'help');
 assert.ok(html.includes('data-component="PulseHelp"'),`Help missing for ${workspace}`);
 assert.ok(!html.includes('data-component="TreasurySummary"'),'Help opened operational records');
}
assert.ok(render('school',true,'treasury').includes('This page belongs to another department'));
assert.ok(!render(null,true,'treasury').includes('data-component="TreasurySummary"'));
console.log('PASS: private asset boundary, question matching, identity gate and help routing across seven workspace states.');

// The calm home opens first for every role, before any staff tool, and only after identity verification.
for (const workspace of [null,'pastor','media','school','attendance','treasury','evangelism']) for (const view of [null,'home']) {
 const html = render(workspace, true, view);
 assert.ok(html.includes('data-component="PulseHome"'), `Calm home missing for ${workspace}`);
 for (const name of ['TreasurySummary','PrivateMediaVault','PastorDashboard','MyNextAction','MemberHome','AskH']) assert.ok(!html.includes(`data-component="${name}"`), `${name} shown on home`);
 assert.ok(!render(workspace,false,view).includes('data-component="PulseHome"'));
}
assert.ok(render('pastor',true,'pastor').includes('data-component="PastorDashboard"'));
assert.ok(render('media',true,'media').includes('data-component="PrivateMediaVault"'));
assert.ok(render('media',true,'media').includes('href="/admin"'),'Department view lost its Home link');
console.log('PASS: calm home first for seven workspace states; dashboards stay one menu step away.');

// General member home must never open staff tools or render before identity verification.
for (const view of ['member', 'treasury', 'media', 'departments']) {
 const html = render(null, true, view);
 assert.ok(html.includes('data-component="MemberHome"'));
 for (const name of ['TreasurySummary','PrivateMediaVault','PastorDashboard']) assert.ok(!html.includes(`data-component="${name}"`));
 assert.ok(!render(null,false,view).includes('data-component="MemberHome"'));
}
for (const workspace of [null, 'media', 'pastor']) {
 assert.ok(render(workspace,true,'next-action').includes('data-component="MyNextAction"'));
 assert.ok(!render(workspace,false,'next-action').includes('data-component="MyNextAction"'));
}
const hints = {};
runInNewContext(output('src/components/admin/PulseHint.tsx'), {exports:hints,require});
const home = {};
runInNewContext(output('src/components/admin/MemberHome.tsx'), {exports:home,require:(name)=>{
 if(name==='./PulseHint')return hints;
 if(name==='./MyNextAction')return {__esModule:true,default:()=>React.createElement('div',{'data-component':'MyNextAction'})};
 if(name==='@/lib/workspace-brand')return {workspaceBrand:{name:'HBG Pulse OS'}};
 if(name==='next/link')return {__esModule:true,default:(props)=>React.createElement('a',props)};
 if(name==='@/lib/workspace-brand')return {workspaceBrand:{name:'HBG Pulse OS'}};
  if(name==='@/lib/supabase')return {supabase:{}};
 if(name==='@/components/ui/MinistryLogo')return {__esModule:true,default:()=>React.createElement('img',{alt:'HBG'})};
 return require(name);
}});
const homeHtml=renderToStaticMarkup(React.createElement(home.default,{name:'<Test> Person',restricted:true}));
assert.ok(homeHtml.includes('Welcome, &lt;Test&gt;'));
assert.ok(homeHtml.includes('data-component="MyNextAction"'));
for(const href of ['/admin?view=help','/admin?view=training','/partnership','/departments']) assert.ok(homeHtml.includes(`href="${href}"`));
assert.ok(!homeHtml.includes('href="/admin?view=treasury"'));
assert.ok(homeHtml.includes('Your leader gives you access'));
assert.ok(!homeHtml.includes('href="/admin?view=pastorate"'));
console.log('PASS: member home identity gate, restricted-route isolation, safe navigation, escaped name and role-specific links.');

for (const workspace of [null,'media','pastor']) {
 assert.ok(render(workspace,true,'profile').includes('data-component="MemberProfile"'));
 assert.ok(!render(workspace,false,'profile').includes('data-component="MemberProfile"'));
}
console.log('PASS own-profile entry is available across roles only after identity readiness.');

const contextual = {};
runInNewContext(output('src/lib/help/context.ts'), {exports:contextual,require});
for (const key of ['prepare','assigned','visit','teacher','class','enrol','service','duty','absence','count','collection','report','upload','newcomer','course']) {
 const [question] = contextual.pageHelp([key], '').suggestions;
 assert.equal(contextual.pageHelp([key],question).match.key,key);
 assert.equal(contextual.pageHelp([],question).match,null);
 assert.equal(contextual.pageHelp([key],question+' failed').match,null);
}
assert.equal(library.helpAnswer('service calendar',[], 'media').answer.includes('Add service'),false);
