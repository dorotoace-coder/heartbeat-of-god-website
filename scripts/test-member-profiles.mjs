import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import{createRequire}from'node:module';import{runInNewContext}from'node:vm';
import ts from'typescript';import React from'react';import{renderToStaticMarkup}from'react-dom/server';
const require=createRequire(import.meta.url);
// Load the same dependency-free TypeScript helpers the pages use in Next.
function loadHelper(file) {
 const exports = {};
 const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
 });
 runInNewContext(outputText, { exports });
 return exports;
}
const password = loadHelper('src/lib/auth/password.ts');
const pulse = loadHelper('src/lib/pulseos.ts');
const hints = {};
runInNewContext(ts.transpileModule(readFileSync('src/components/admin/PulseHint.tsx','utf8'), {
 compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
}).outputText, {exports:hints,require});
function load(file,state){let hook=0;const exports={};runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,URLSearchParams,process:{env:{NEXT_PUBLIC_WA_PRODUCTION_PILOT:"true"}},require:(id)=>{
 if(id==='./PulseHint')return hints;
 if(id==='./WhatsAppPreferences')return {default:()=>React.createElement('div',null,'WhatsApp pilot fixture')};
 if(id==='react')return {...React,useState:(initial)=>[hook<state.length?state[hook++]:initial,()=>{}],useEffect:()=>{}};
 if(id==='next/navigation')return {useRouter:()=>({push:()=>{}}),useSearchParams:()=>new URLSearchParams()};
 if(id==='@/lib/help/proactive')return {offerHelp:()=>{}};
 if(id==='@/components/admin/AskH')return {__esModule:true,default:()=>null};
 if(id==='@/lib/pulseos')return pulse;
 if(id==='@/lib/auth/password')return password;
 if(id==='next/link')return {__esModule:true,default:(props)=>React.createElement('a',props)};
 if(id==='next/image')return {__esModule:true,default:(props)=>{const imageProps={...props};for(const key of ['priority','preload','fill'])delete imageProps[key];return React.createElement('img',imageProps);}};
 if(id.endsWith('.module.css'))return new Proxy({},{get:(_,key)=>String(key)});
 if(id==='@/lib/auth/callback')return {safeCallback:()=>'/admin'};
 if(id==='@/components/ui/MinistryLogo')return {__esModule:true,default:()=>React.createElement('img',{alt:'HBG'})};
 if(id==='@/lib/supabase')return {supabase:{}};
 if(id==='@/components/auth/ForgotPassword')return {__esModule:true,default:()=>React.createElement('button',null,'Forgot password?')};
 return require(id);
}});return renderToStaticMarkup(React.createElement(exports.default));}
for(const mode of ['signin','signup']){
 // Hook order: showPassword, email, fullName, password, loading, error, success, mode.
 const html=load('src/app/login/page.tsx',[false,'','','',false,'','',mode]);
 assert.ok(html.includes('HBG Pulse OS'));assert.ok(html.includes('/hbg-logo-premium.png'));
 assert.ok(!/System Uplink|Terminal Access|Register New Unit|Initialize Subsystem|Beacon Status/.test(html));
 assert.ok(html.includes('Email'));assert.ok(html.includes('Password'));
 const passwordInput = html.match(/<input\b[^>]*\bid="password"[^>]*>/i)?.[0];
 assert.ok(passwordInput, 'Password input is present');
 const minimum = passwordInput.match(/\bminlength="(\d+)"/i)?.[1];
 assert.equal(minimum, mode === 'signup' ? String(password.PASSWORD_MIN_LENGTH) : undefined);
 assert.equal(html.includes(password.PASSWORD_RULE), mode === 'signup');
 assert.equal(html.includes('Full name'),mode==='signup',`Full name shown only when creating an account (${mode})`);
}
const profile={full_name:'Synthetic Visitor',email:'person@example.invalid',phone:'',address:'',member_type:'exploring',department_id:'',ministry_emails:false,partnership_invitations:false,reviewed_at:null};
const html=load('src/components/admin/MemberProfile.tsx',[null,false,profile,[{id:'synthetic-department',name:'Sanitary Department'}],'Your details are awaiting staff review.',false]);
assert.ok(html.includes('Phone number (optional)'));assert.ok(html.includes('Address (optional)'));assert.ok(html.includes('Sanitary Department'));
assert.ok(!html.includes(' checked=""'),'contact preferences must not be preselected');
assert.ok(html.includes('staff review')||html.includes('Staff review'));assert.ok(html.includes('It does not give staff access'));
console.log('PASS branded sign-in/sign-up, real logo, plain-language labels, optional contact fields, department interest, unchecked email choices and staff-review disclosure.');
for (const admitted of [false,true]) {
 const html=load('src/components/admin/MemberProfile.tsx',[{id:'synthetic-account'},admitted,profile,[],'Profile ready.',false]);
 assert.equal(html.includes('WhatsApp pilot fixture'),admitted);
}
