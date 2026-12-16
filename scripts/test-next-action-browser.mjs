// Fictional adapter only; this script refuses external app targets.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3242';assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
await mkdir('/tmp/hbg-next-action-screenshots',{recursive:true});
try {for(const width of [390,1280])for(const reducedMotion of ['reduce','no-preference']) {
 const plan={id:id(9),title:'Fictional Sunday service',service_date:'2027-01-10',service_time:'09:00:00',coordinator:'Fictional coordinator',version:1,cancelled:false,needs_review:false};
 let task={id:id(10),service_id:plan.id,title:'Prepare generator fuel',category:'facilities',owner_id:id(3),owner:'Fictional worker',backup_id:null,backup:null,due_at:'2027-01-09T15:00:00Z',arrival_at:'2027-01-10T07:00:00Z',response:'pending',backup_response:'pending',status:'todo',note:'',cancelled:false,version:1,funding:null};
 let failLoad=false,lost=true;const commands=[],receipts=new Map();
 let suggestion=null;
 async function open(role,path='/admin?view=next-action') {
  const context=await browser.newContext({hasTouch:width===390,viewport:{width,height:1000},reducedMotion});
  const user={id:role==='lead'?id(1):id(3),email:`${role}@example.test`,aud:'authenticated',role:'authenticated'};
  const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:'authenticated',exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
  await context.addInitScript(({user,token,base})=>{if(location.origin===base)localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:Date.now()/1000+3600}));},{user,token,base});
  const page=await context.newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);
   if(url.origin===base)return route.continue();if(url.hostname!=='placeholder.supabase.co')return route.abort();
   const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/auth/v1/user')return reply(user);
   if(endpoint==='staff_workspace')return reply(role==='lead'?'pastor':'media');
   if(endpoint==='staff_workspaces')return reply([role==='lead'?'pastor':'media']);
   if(endpoint==='pastorate_is_lead')return reply(role==='lead');
   if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
   if(endpoint==='profiles')return reply({full_name:'Fictional '+role,role:role==='lead'?'owner':'leader'});
   if(endpoint==='home_reminder')return reply(suggestion);
   if(endpoint==='duty_reports'){
    assert.equal(req.postDataJSON().p_service,plan.id);
    return reply({lead:false,services:[{id:plan.id,title:plan.title,date:plan.service_date,time:plan.service_time,status:null}]});
   }
   if(endpoint==='duty_absences')return reply({lead:false,services:[],notices:[{id:id(8),service:plan.title,worker:'Example',manage:true,duties:[]}]});
   if(endpoint==='department_service_reports')return reply({lead:false,catalog:[{id:'media',name:'Media',check:'Ready?'}],reports:[{service:plan.id,department:'media',time:plan.service_time,title:plan.title,available:true}]});
   if(endpoint==='preparation_state') {
    if(failLoad)return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({message:'Fictional failure'})});
    return reply({actor:user.id,lead:role==='lead',finance:false,churches:[],expense_options:[],services:[{...plan,can_manage:role==='lead'}],tasks:task?[task]:[]});
   }
   if(endpoint==='preparation_command') {
    const args=req.postDataJSON();commands.push(args);
    if(receipts.has(args.p_request))return reply(receipts.get(args.p_request));
    assert.equal(args.p_action,'respond');assert.equal(args.p_target,task.id);assert.equal(args.p_version,task.version);
    task={...task,response:args.p_body.response,version:task.version+1};
    const result={id:task.id,version:task.version};receipts.set(args.p_request,result);
    if(lost){lost=false;return route.abort('failed');}return reply(result);
   }
   if(req.method()==='HEAD')return route.fulfill({status:200,headers:{'content-range':'*/0'},body:''});
   return reply([]);
  });
  if(path==='/admin' && suggestion?.kind==='prepare') await page.clock.install();
  await page.goto(base+path);
  return {page,close:async()=>{assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await context.close();}};
 }
 for(const [kind,target,anchor] of [
  ['prepare',task.id,'duty-'+task.id],['blocked',task.id,'duty-'+task.id],['overdue',task.id,'duty-'+task.id],
  ['noticeReview',id(8),'notice-'+id(8)],['coverReview',id(8),'notice-'+id(8)],
  ['reportReview','media','report-'+plan.id+'-media'],['reply',task.id,'duty-'+task.id],['acknowledge',id(8),'notice-'+id(8)],['report','media','report-'+plan.id+'-media']]){
  suggestion={kind,target,due:task.due_at,service:plan.id,date:plan.service_date,time:'09:00'};
  const home=await open('worker','/admin');
  const card=home.page.getByRole('region',{name:'Wordie’s next suggestion'});
  await expect(card).toBeVisible();
  const hint=card.getByRole('button',{name:'Help with Wordie’s suggestion'});
  const explanation=home.page.getByText(/Wordie checks for cover/);
  if(kind==='prepare'){
   const initial=suggestion;
   suggestion=null;
   await home.page.clock.fastForward(301000);
   await expect(card).toBeHidden();
   suggestion=initial;
   await home.page.clock.fastForward(301000);
   await expect(card).toBeVisible();
   await card.getByRole('button',{name:'Later'}).click();
   const refresh=home.page.waitForResponse(response=>response.url().endsWith('/home_reminder'));
   await home.page.clock.fastForward(301000);
   await refresh;
   await expect(card).toBeHidden();
   suggestion={...initial,urgent:true};
   await home.page.clock.fastForward(301000);
   await expect(card).toBeVisible();
  }
  if(kind==='reply') {
   if(width===390) await hint.tap();
   else await hint.hover();
   await expect(explanation).toBeVisible();
   await home.page.keyboard.press('Escape');
   await expect(explanation).toBeHidden();
   await card.getByRole('button',{name:'Later'}).click();
   await expect(card).toBeHidden();
   await home.page.reload();
  } else if(kind==='report'){
   await hint.focus();
   await home.page.keyboard.press('Enter');
   await expect(explanation).toBeVisible();
   await home.page.keyboard.press('Escape');
  }
  await card.getByRole('link').click();
  await expect(home.page.locator('#'+anchor)).toBeFocused();
  if(kind==='reportReview') await expect(home.page.getByRole('button',{name:'Submit report'})).toHaveCount(0);
  assert.equal(commands.length,0);
  await home.close();
 }
 suggestion=null;
 let session=await open('worker'),p=session.page;
 await expect(p.getByRole('heading',{name:'My next action'})).toBeVisible();
 await p.getByRole('button',{name:'Maybe later'}).click();
 await p.getByRole('button',{name:'Ask Wordie'}).click();
 await p.getByRole('button',{name:'Show me around this page'}).click();
 const tour=p.getByRole('region',{name:'Walkthrough with Wordie'});
 await tour.getByRole('button',{name:'Next'}).click();
 await tour.getByRole('button',{name:'Next'}).click();
 await expect(p.locator('[data-h-current]')).toHaveText('I can serve');
 await p.keyboard.press('Escape');
 await expect(tour).toHaveCount(0);
 await expect(p.getByRole('button',{name:'Ask Wordie'})).toBeFocused();
 assert.equal(commands.length,0);
 await p.getByRole('button',{name:'I can’t serve',exact:true}).click();
 await expect(p.getByText(/fetch|save could not|failed/i)).toBeVisible();
 await p.getByRole('button',{name:'I can’t serve',exact:true}).click();
 await expect(p.getByText('You said you can’t serve. Your coordinator will find cover.')).toBeVisible();
 assert.equal(commands.length,2);assert.equal(commands[0].p_request,commands[1].p_request);assert.equal(task.version,2);
 await p.screenshot({path:`/tmp/hbg-next-action-screenshots/worker-${width}-${reducedMotion}.png`,fullPage:true});
 // A failed refresh must clear stale action controls and recover cleanly.
 failLoad=true;await p.getByRole('button',{name:'Refresh',exact:true}).click();await expect(p.getByRole('alert').filter({hasText:'Your tasks could not load'})).toBeVisible();await expect(p.getByRole('link',{name:'Open my duty',exact:true})).toHaveCount(0);
 failLoad=false;await p.getByRole('button',{name:'Refresh',exact:true}).click();await expect(p.getByRole('link',{name:'Open my duty',exact:true})).toBeVisible();await p.getByRole('link',{name:'Open my duty',exact:true}).click();await expect(p.locator(`#duty-${task.id}`)).toBeFocused();await session.close();
 session=await open('lead','/admin?view=pastor');p=session.page;
 const attention=p.getByRole('region',{name:'Needs attention',exact:true});await expect(attention.getByText('Needs cover',{exact:true})).toBeVisible();await expect(attention.getByRole('link',{name:/Needs cover: Prepare generator fuel/})).toBeVisible();
 await p.screenshot({path:`/tmp/hbg-next-action-screenshots/pastor-${width}-${reducedMotion}.png`,fullPage:true});await session.close();
 // Completed work with no funding action shows a clear empty state.
 task={...task,status:'done',response:'accepted'};session=await open('worker');p=session.page;await expect(p.getByText('No service tasks need action from you right now.')).toBeVisible();await expect(p.getByRole('button',{name:'I can serve'})).toHaveCount(0);await session.close();
 // Availability is persisted through the same guarded command; backup acceptance is not primary assignment.
 task={...task,status:'todo',response:'pending',version:3};session=await open('worker');p=session.page;await p.getByRole('button',{name:'I can serve',exact:true}).click();await expect(p.getByText('Prepare for your duty',{exact:true})).toBeVisible();assert.equal(task.response,'accepted');await session.close();
 task={...task,funding:{amount:10000,currency:'NGN',expense_id:id(8),expense_status:'approved',released:true,receipt_submitted:false,settled:false,actual_amount:null,receipt_ref:null,balance_recorded:false}};session=await open('worker');p=session.page;await expect(p.getByRole('link',{name:'Submit receipt',exact:true})).toBeVisible();await session.close();
 task={...task,owner_id:id(7),backup_id:id(3),backup_response:'accepted',funding:null};session=await open('worker');p=session.page;await expect(p.getByText('You can be the backup. Your coordinator will confirm.')).toBeVisible();await expect(p.getByRole('button',{name:'I can serve'})).toHaveCount(0);await session.close();
 console.log(`PASS next action retry, cover, availability, backup, receipt, error recovery, duty deep link, Pastor attention and empty state ${width}px ${reducedMotion}`);
 }} finally {await browser.close();}
