// Fictional backend adapter. SQL tests separately enforce the real authorization rules.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3242';assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,roles={lead:id(1),coordinator:id(2),worker:id(3),backup:id(4),treasurer:id(5),reviewer:id(6)};
await mkdir('/tmp/hbg-preparation-screenshots',{recursive:true});
try{for(const width of [390,1280])for(const reducedMotion of ['reduce','no-preference']){
 let plan={id:id(9),title:'Fictional Sunday service',service_date:'2027-01-10',service_time:'09:00:00',coordinator:null,version:0,cancelled:false,needs_review:false},tasks=[],receipts=new Map(),lost=false,requests=[],expenseRequester;
 let upcoming=[], repeatRequests=[];
 let batch;
 async function open(role,series=false){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion});const user={id:roles[role],email:`${role}@example.test`,aud:'authenticated',role:'authenticated'};
  const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:'authenticated',exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
  await context.addInitScript(({user,token,base,series})=>{if(location.origin===base)localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:series?Date.parse('2027-01-01')/1000:Date.now()/1000+3600}));},{user,token,base,series});
  const page=await context.newPage();if(series)await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const finance=['treasurer','reviewer'].includes(role),manage=['lead','coordinator'].includes(role);
  await page.route('**/*',async route=>{const r=route.request(),url=new URL(r.url()),endpoint=url.pathname.split('/').at(-1);if(url.origin===base)return route.continue();if(url.hostname!=='placeholder.supabase.co')return route.abort();const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)}),deny=message=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({message,code:'42501'})});
   if(url.pathname==='/auth/v1/user')return reply(user);if(endpoint==='staff_workspace')return reply(role==='lead'?'pastor':finance?'treasury':'media');if(endpoint==='staff_workspaces')return reply([role==='lead'?'pastor':finance?'treasury':'media']);if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});if(endpoint==='profiles')return reply({full_name:'Fictional '+role,role:role==='lead'?'owner':'leader'});
   if(series && endpoint==='pastorate_is_lead')return reply(role==='lead');
   if(series && endpoint==='pulse_people_index')return reply(['Alpha','Beta'].map((name,i)=>({full_name:name,user_id:id(i+2),email:name+'@example.test'})));
   if(series && endpoint==='schedule_service_series'){assert.equal(role,'lead');batch=r.postDataJSON();return reply(batch.p_dates.length);}
   if(endpoint==='preparation_state')return reply({actor:user.id,lead:role==='lead',finance,churches:finance?[id(8)]:[],expense_options:[],services:[{...plan,can_manage:manage},...upcoming.map(s=>({...s,can_manage:manage}))],tasks:tasks.filter(t=>manage||t.owner_id===user.id||t.backup_id===user.id||finance&&t.funding)});
   const args=r.postDataJSON()||{},body=args.p_body||{},task=tasks.find(t=>t.id===args.p_target||t.id===args.p_task);
   if(endpoint==='repeat_service_duties'){
    assert.equal(role,'lead');
    repeatRequests.push(args);
    assert.deepEqual(args.p_duties,[{id:tasks[0].id,version:tasks[0].version}]);
    assert.deepEqual(args.p_dates.map(d=>d.id),upcoming.map(s=>s.id));
    if(repeatRequests.length===1)return route.abort('failed');
    assert.equal(args.p_request,repeatRequests[0].p_request);
    upcoming=upcoming.map(s=>({...s,version:1,coordinator:plan.coordinator}));
    return reply(2);
   }
   if(endpoint==='preparation_command'){
    requests.push(args);if(receipts.has(args.p_request))return reply(receipts.get(args.p_request));
    if(args.p_action==='plan'){plan={...plan,version:1,coordinator:'Fictional coordinator'};const result={id:plan.id,version:1};receipts.set(args.p_request,result);return reply(result);}
    if(args.p_action==='save_task'){
     tasks.push({id:args.p_target,service_id:plan.id,title:body.title,category:body.category,owner_id:roles.worker,owner:'Fictional worker',backup_id:roles.backup,backup:'Fictional backup',due_at:body.due_at,arrival_at:body.arrival_at,response:'pending',backup_response:'pending',status:'todo',note:'',cancelled:false,version:1,funding:null});
     const result={id:args.p_target,version:1};receipts.set(args.p_request,result);if(!lost){lost=true;return route.abort('failed');}return reply(result);
    }
    if(!task||task.version!==args.p_version)return deny('This duty changed. Refresh before editing.');
    if(args.p_action==='respond')task.response=body.response;
    if(args.p_action==='status'){if(body.status==='done'&&task.funding&&!task.funding.released)return deny('Funding has not been recorded as released or paid');task.status=body.status;task.note=body.note;}
    if(args.p_action==='request_funding')task.funding={amount:body.amount,currency:body.currency,expense_id:null,expense_status:null,released:false,receipt_submitted:false,actual_amount:null,receipt_ref:null,balance_recorded:false,settled:false};
    if(args.p_action==='release')task.funding.released=true;
    if(args.p_action==='receipt'){task.funding.receipt_submitted=true;task.funding.actual_amount=body.actual_amount;task.funding.receipt_ref=body.reference;}
    task.version++;const result={id:task.id,version:task.version};receipts.set(args.p_request,result);return reply(result);
   }
   if(endpoint==='preparation_create_expense'){if(receipts.has(args.p_request))return reply(receipts.get(args.p_request));task.funding.expense_id=args.p_expense;task.funding.expense_status='requested';task.version++;expenseRequester=role;const result={id:task.id,version:task.version};receipts.set(args.p_request,result);return reply(result);}
   if(endpoint==='treasury_decide_expense'){if(role===expenseRequester)return deny('You cannot approve your own request.');tasks[0].funding.expense_status=args.p_approve?'approved':'rejected';return reply(null);}
   if(endpoint==='preparation_pay_expense'){tasks[0].funding.expense_status='paid';tasks[0].funding.settled=true;return reply(null);}
   return reply([]);
  });
  await page.goto(base+'/admin?view=preparation');await expect(page.getByRole('heading',{name:'Service preparation',exact:true})).toBeVisible();await expect(page.getByRole('combobox',{name:'Service',exact:true})).toBeVisible();
  return {page,close:async()=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);await context.close();}};
 }
 const preview=await open('lead',true);
 const planner=preview.page.locator('details').filter({hasText:'Plan multiple services'}).last();
 await planner.locator('summary').first().click();
 await planner.getByRole('button',{name:'Help with Plan multiple services'}).click();
 await expect(preview.page.getByRole('dialog',{name:'Plan multiple services'})).toBeVisible();
 await preview.page.keyboard.press('Escape');
 await planner.getByLabel('First service').fill('2027-01-03');
 await planner.getByLabel('Through').fill('2027-02-28');
 await planner.getByLabel('Repeat').selectOption('monthly');
 await expect(planner.getByRole('combobox')).toHaveCount(3);
 await planner.getByLabel('Repeat').selectOption('fortnightly');
 await expect(planner.getByRole('combobox')).toHaveCount(6);
 await planner.getByLabel('Repeat').selectOption('weekly');
 await planner.getByRole('checkbox',{name:/Alpha/}).check();
 await planner.getByRole('checkbox',{name:/Beta/}).check();
 await planner.getByRole('button',{name:/Rotate selected/}).click();
 await expect(planner.getByText(/Skipped/)).toHaveCount(1);
 await planner.getByRole('combobox').last().selectOption(id(2));
 assert.equal(await preview.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(batch,undefined);
 await planner.getByRole('button',{name:'Save all services'}).click();
 await expect(preview.page.getByText(/Saved 8 services/)).toBeVisible();
 assert.deepEqual(batch.p_dates.map(x=>x.person),[2,3,2,3,2,3,2,2].map(id));
 await preview.close();
 let session=await open('lead'),page=session.page;
 await page.getByRole('button',{name:'Help with Save coordinator',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Save coordinator'})).toBeVisible();
 await page.keyboard.press('Escape');
 assert.equal(requests.length,0);
 await page.getByLabel('Service coordinator (sign-in email)').fill('coordinator@example.test');await page.getByRole('button',{name:'Save coordinator',exact:true}).click();
 await page.getByText('Add a preparation duty',{exact:true}).click();await page.getByLabel('Duty',{exact:true}).fill('Prepare generator fuel');await page.getByLabel('Responsible worker (sign-in email)').fill('worker@example.test');await page.getByLabel('Backup worker (sign-in email)').fill('backup@example.test');await page.getByLabel('Due by (Lagos time)').fill('2027-01-09T16:00');
 await page.getByRole('button',{name:'Add duty',exact:true}).click();await expect(page.getByLabel('Duty',{exact:true})).toHaveValue('Prepare generator fuel');
 await page.getByRole('button',{name:'Add duty',exact:true}).click();await expect(page.getByRole('heading',{name:'Prepare generator fuel',exact:true})).toHaveCount(1);
 const attempts=requests.filter(r=>r.p_action==='save_task');assert.equal(attempts.length,2);assert.equal(attempts[0].p_request,attempts[1].p_request);assert.equal(tasks.length,1);
 await page.screenshot({path:`/tmp/hbg-preparation-screenshots/coordinator-${width}-${reducedMotion}.png`,fullPage:true});await session.close();
 session=await open('worker');page=session.page;await expect(page.getByText('Treasury handling',{exact:true})).toHaveCount(0);await expect(page.getByText('Manage this duty',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'I can serve',exact:true}).click();await expect(page.getByText('Responsible: Fictional worker · Can serve',{exact:true})).toBeVisible();await page.getByText('Request funds for this duty',{exact:true}).click();await page.getByLabel('Amount',{exact:true}).fill('10000');await page.getByRole('button',{name:'Send funding request',exact:true}).click();await expect(page.getByText('Funding requested',{exact:true})).toBeVisible();await session.close();
 session=await open('treasurer');page=session.page;await page.getByText('Treasury handling',{exact:true}).click();await page.getByRole('combobox',{name:/Treasury account/}).selectOption(id(8));await page.getByRole('button',{name:'Create and link expense request',exact:true}).click();await expect(page.getByRole('button',{name:'Record Treasury decision',includeHidden:true})).toHaveCount(1);await page.getByText('Treasury handling',{exact:true}).click();await page.getByRole('button',{name:'Record Treasury decision',exact:true}).click();await expect(page.getByText('You cannot approve your own request.',{exact:true})).toBeVisible();await session.close();
 session=await open('reviewer');page=session.page;await page.getByText('Treasury handling',{exact:true}).click();await page.getByRole('button',{name:'Record Treasury decision',exact:true}).click();await expect(page.getByText('Approved · release pending',{exact:true})).toBeVisible();await session.close();
 session=await open('treasurer');page=session.page;await page.getByText('Treasury handling',{exact:true}).click();await page.getByLabel('Actual advance handover reference').fill('Fictional handover');await page.getByRole('button',{name:'Record funds handed over',exact:true}).click();await expect(page.getByText('Advance released · receipt needed',{exact:true})).toBeVisible();await session.close();
 session=await open('worker');page=session.page;await page.getByText('Submit purchase receipt',{exact:true}).click();await page.getByLabel('Receipt reference',{exact:true}).fill('Fictional receipt');await page.getByLabel('Actual cost (NGN)',{exact:true}).fill('10000');await page.getByRole('button',{name:'Submit receipt for review',exact:true}).click();await expect(page.getByText('Receipt submitted · Treasury review needed',{exact:true})).toBeVisible();
 await page.getByText('Update progress',{exact:true}).click();await page.getByRole('combobox',{name:/^Progress/}).selectOption('done');await page.getByRole('button',{name:'Save progress',exact:true}).click();await expect(page.locator('article span').filter({hasText:/^Done$/})).toBeVisible();await expect(page.getByText('Receipt submitted · Treasury review needed',{exact:true})).toBeVisible();await page.screenshot({path:`/tmp/hbg-preparation-screenshots/worker-${width}-${reducedMotion}.png`,fullPage:true});await session.close();
 session=await open('treasurer');page=session.page;await page.getByText('Treasury handling',{exact:true}).click();await page.getByRole('button',{name:'Confirm paid expense after receipt review',exact:true}).click();await expect(page.getByText('Expense settled',{exact:true})).toBeVisible();await page.screenshot({path:`/tmp/hbg-preparation-screenshots/treasury-${width}-${reducedMotion}.png`,fullPage:true});await session.close();
 upcoming=['2099-01-11','2099-01-18'].map((service_date,i)=>({...plan,id:id(51+i),service_date,service_time:'10:00:00',coordinator:null,version:0}));
 session=await open('worker');page=session.page;
 await page.getByRole('combobox',{name:'Service',exact:true}).selectOption(upcoming[0].id);
 await expect(page.getByText('Repeat a service checklist')).toHaveCount(0);
 await session.close();
 session=await open('lead');page=session.page;
 await page.getByRole('combobox',{name:'Service',exact:true}).selectOption(upcoming[0].id);
 await page.getByText('Repeat a service checklist',{exact:true}).click();
 await expect(page.getByText(/Appoint coordinator/)).toHaveCount(1);
 await page.getByText(/Include more dates/).click();
 await page.getByRole('checkbox',{name:/2099-01-18/}).check();
 await expect(page.getByText(/Appoint coordinator/)).toHaveCount(2);
 const hint=page.getByRole('button',{name:'Help with Repeat duties'});
 await hint.focus();await page.keyboard.press('Enter');
 await expect(page.getByRole('dialog',{name:'Repeat duties'})).toBeVisible();
 await page.keyboard.press('Escape');assert.equal(repeatRequests.length,0);
 const assign=page.getByRole('button',{name:'Assign 2 duties',exact:true});
 await assign.click();await expect(page.getByRole('alert').filter({hasText:'Save unconfirmed'})).toBeVisible();
 await assign.click();await expect(page.getByText('2 duties assigned. Workers can now confirm.',{exact:true}).first()).toBeVisible();
 assert.equal(repeatRequests.length,2);await session.close();
 console.log(`PASS preparation setup, uncertain-save retry, scoped worker response, independent expense approval, advance, receipt and settlement ${width}px ${reducedMotion}`);
}}catch(error){for(const context of browser.contexts())for(const page of context.pages()){console.error((await page.locator('body').innerText()).slice(0,5000));await page.screenshot({path:'/tmp/hbg-preparation-error.png',fullPage:true});}throw error;}finally{await browser.close();}
