// Fictional courses and identities; no real learners or curriculum writes.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3226';assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const content={id:'foundation',title:'Foundation School',summary:'Fictional training fixture',lessons:[{id:'l1',title:'Student lesson',objective:'Learn',paragraphs:['Student teaching'],scripture:[{reference:'Example 1:1',version:'KJV',text:'Saved KJV passage fixture'}],reflection:'Apply this lesson'}],role:{duties:['Attend the lesson'],boundaries:['Ask for guidance'],reportsTo:'Teacher'},standards:['Prepare'],scripts:Array.from({length:5},(_,i)=>({situation:'Teacher conversation '+i,words:'Teacher guide words'})),drills:[{situation:'Class practice',wrong:'Wrong',right:'Right'}],checklist:{before:['Prepare register'],after:['Record attendance']},quiz:Array.from({length:3},(_,i)=>({id:'q'+i,question:'Question '+i,options:['One','Two'],correctIndex:1,explanation:'Explanation'})),testimony:{kind:'placeholder',text:'Fictional placeholder'}};
try{for(const width of [390,1280])for(const role of ['student','teacher','pastor']){
 const context=await browser.newContext({viewport:{width,height:1000}});
 const user={id:'00000000-0000-4000-8000-000000000001',email:'learner@example.test',role:'authenticated',aud:'authenticated'};
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
 await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
 const page=await context.newPage();let saves=0;
 await page.route('**/*',route=>{
 const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);if(url.origin===base)return route.continue();
 if(url.hostname!=='placeholder.supabase.co')return route.abort();
 const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 if(url.pathname==='/auth/v1/user')return reply(user);
 if(endpoint==='staff_workspace')return reply(role==='pastor'?'pastor':'school');if(endpoint==='staff_workspaces')return reply([role==='pastor'?'pastor':'school']);
 if(endpoint==='profiles')return reply({full_name:'Example',role:'owner'});
 if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-05',courses:[]});
 if(endpoint==='training_access')return reply({allowed:true,pastor:role==='pastor'});
 if(endpoint==='training_modules')return reply([{id:'foundation',revision:1,status:'published',content,updated_at:'2026-12-05T00:00:00Z'}]);
 if(endpoint==='training_learners')return reply([{id:'learner',user_id:user.id,person_id:null,display_name:'Example learner',active:true}]);
 if(endpoint==='training_enrolments')return reply([{learner_id:'learner',module_id:'foundation',reviewer_id:role==='teacher'?user.id:null,foundation_class_id:null}]);
 if(endpoint==='training_progress')return reply(saves?[{learner_id:'learner',module_id:'foundation',revision:1,read_lesson_ids:['l1'],quiz_passed:false}]:[]);
 if(endpoint==='training_record_request'){const body=req.postDataJSON();assert.equal(body.p_module,'foundation');assert.equal(body.p_revision,1);assert.deepEqual(body.p_lessons,['l1']);saves++;return reply({read_lesson_ids:['l1'],quiz_passed:false});}
 return reply([]);
 });
 await page.goto(base+'/admin?view=training&course=foundation');
 await expect(page.getByRole('heading',{name:'Foundation School · Student lessons',exact:true})).toBeVisible();
 await expect(page.getByText('Heartbeat of God · Workers Training',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Scripts',exact:true})).toHaveCount(0);
 await expect(page.getByText('Teacher guide words',{exact:true})).toHaveCount(0);
 const verse=page.getByRole('button',{name:/Read Example 1:1/});await verse.click();
 const dialog=page.getByRole('dialog',{name:'Example 1:1 · KJV'});await expect(dialog).toBeVisible();await expect(dialog.getByText('Saved KJV passage fixture')).toBeVisible();
 await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(verse).toBeFocused();
 if(role==='student'){
 await expect(page.getByRole('button',{name:'Teacher’s guide',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Edit curriculum',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Mark this lesson read',exact:true}).click();await expect.poll(()=>saves).toBe(1);
 }else{
 await page.getByRole('button',{name:'Teacher’s guide',exact:true}).click();await expect(page.getByRole('heading',{name:'Foundation School · Teacher’s guide',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Mark this lesson read',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Conversations',exact:true}).click();await expect(page.getByText('Teacher guide words',{exact:false}).first()).toBeVisible();
 }
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 console.log(`PASS ${role} at ${width}px: distinct role view, unchanged curriculum, Scripture popup/focus and progress boundary`);
 await context.close();
}}finally{await browser.close();}
