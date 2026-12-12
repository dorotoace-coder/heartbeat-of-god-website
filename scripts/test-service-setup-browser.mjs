// Fictional local adapter. No live account or database writes.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3242';assert.equal(new URL(base).hostname,'127.0.0.1');
const oldBug=process.env.EXPECT_OLD_BUG==='1';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
await mkdir('/tmp/hbg-service-setup-screenshots',{recursive:true});
try{for(const width of oldBug?[390]:[390,1280])for(const reducedMotion of oldBug?['reduce']:['reduce','no-preference']){
 const user={id:id(1),email:'lead@example.test',aud:'authenticated',role:'authenticated'};
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:'authenticated',exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
 const context=await browser.newContext({viewport:{width,height:1000},reducedMotion});
 await context.addInitScript(({user,token,base})=>{if(location.origin===base)localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:Date.now()/1000+3600}));},{user,token,base});
 const p=await context.newPage();p.setDefaultTimeout(15000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 let services=[{id:id(9),title:'Fictional existing service',service_date:'2027-01-10',service_time:'09:00:00',coordinator:null,version:0,cancelled:false,needs_review:false,can_manage:true}],calls=0,failSave=!oldBug,allowed=true,failAccess=!oldBug,isLead=true,malformed=false;
 await p.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);
  if(url.origin===base)return route.continue();if(url.hostname!=='placeholder.supabase.co')return route.abort();
  const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)}),deny=(message,code='42501')=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({message,code})});
  if(url.pathname==='/auth/v1/user')return reply(user);
  if(endpoint==='staff_workspace')return reply('pastor');if(endpoint==='staff_workspaces')return reply(['pastor']);
  if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
  if(endpoint==='profiles')return reply({full_name:'Fictional lead',role:'owner'});
  if(endpoint==='pastorate_is_lead')return reply(true);
  if(endpoint==='can_add_pulse_service'){if(failAccess){failAccess=false;return deny('Fictional permission check failure');}return reply(allowed);}
  if(endpoint==='preparation_state')return reply(malformed?{actor:user.id,lead:true,services:[{}],tasks:[]}:{actor:user.id,lead:isLead,finance:false,churches:[],expense_options:[],services:isLead?services:services.filter(s=>s.id!==id(11)).map(s=>({...s,can_manage:false})),tasks:[]});
  if(endpoint==='add_pulse_service'){
   calls++;const args=req.postDataJSON();if(isLead)assert.deepEqual(args,{p_title:'Fictional celebration',p_date:'2027-01-13',p_time:'07:30'});await new Promise(resolve=>setTimeout(resolve,250));
   if(failSave){failSave=false;return deny('Fictional network error');}
   let service=services.find(s=>s.service_date===args.p_date&&s.service_time==='07:30:00');const existing=!!service;
   if(!service){service={...services[0],id:id(isLead?10:11),title:args.p_title,service_date:args.p_date,service_time:'07:30:00'};services.push(service);}
   return reply({service,existing});
  }
  if(endpoint==='preparation_command'){
   const args=req.postDataJSON();if(args.p_action==='save_task')return deny('Use an existing verified login email','22023');assert.equal(args.p_action,'plan');
   if(args.p_body.coordinator_email!=='lead@example.test')return deny('Use an existing verified login email','22023');
   const service=services.find(s=>s.id===args.p_service);assert.ok(service);service.coordinator='Fictional lead';service.version++;
   return reply({id:service.id,version:service.version});
  }
  return reply([]);
 });
 await p.goto(base+'/admin?view=preparation');
 if(oldBug){await p.getByText('Missing service? Add it to the shared calendar',{exact:true}).click();await p.getByRole('button',{name:'Add service',exact:true}).click();}
 else {await expect(p.getByRole('alert').filter({hasText:'Service creation access could not be checked'})).toBeVisible();await p.getByRole('button',{name:'Retry calendar access',exact:true}).click();await p.getByRole('button',{name:'Add a missing service',exact:true}).click();}
 await p.getByRole('button',{name:'Save service',exact:true}).click();
 await expect(p.getByText(oldBug?'Enter the service name, date and start time.':'Enter the service name.',{exact:true})).toBeVisible();
 // Model native/autofill edits that update DOM values before React change events.
 for(const [label,value] of [['Service name','Fictional celebration'],['Date','2027-01-13'],['Start time (Lagos time)','07:30']])await p.getByLabel(label,{exact:true}).evaluate((el,v)=>{el.value=v;},value);
 await p.getByRole('button',{name:'Save service',exact:true}).click();
 if(oldBug){assert.equal(calls,0);await expect(p.getByLabel('Service name',{exact:true})).toHaveValue('Fictional celebration');console.log('REPRODUCED native/autofill values visible but old save checks empty React state');await context.close();continue;}
 await expect(p.getByRole('combobox',{name:'Service',exact:true})).toBeDisabled();await expect(p.getByText(/Could not save the service/)).toBeVisible();await expect(p.getByLabel('Service name',{exact:true})).toHaveValue('Fictional celebration');
 await p.getByRole('button',{name:'Save service',exact:true}).click();await expect(p.getByRole('combobox',{name:'Service',exact:true})).toHaveValue(id(10));assert.equal(services.length,2);
 const setup=p.locator('details').filter({has:p.getByText('Set service coordinator',{exact:true})});
 await expect(p.getByText('Add duty will appear here after the coordinator is saved successfully.')).toBeVisible();
 await setup.getByLabel('Coordinator’s existing login email').fill('not-registered@example.test');await setup.getByRole('button',{name:'Save coordinator',exact:true}).click();
 await expect(setup.getByRole('status')).toContainText('Coordinator not saved:');assert.equal(services[1].version,0);await expect(p.getByText('Add a preparation duty',{exact:true})).toHaveCount(0);
 await setup.getByRole('button',{name:'Use my login email',exact:true}).click();await expect(setup.getByLabel('Coordinator’s existing login email')).toHaveValue(user.email);
 await setup.getByRole('button',{name:'Save coordinator',exact:true}).click();await expect(p.getByText('Add a preparation duty',{exact:true})).toBeVisible();await expect(p.getByText('Coordinator: Fictional lead',{exact:true})).toBeVisible();
 await p.getByText('Add a preparation duty',{exact:true}).click();await expect(p.getByRole('button',{name:'Add duty',exact:true})).toBeVisible();
 const form=p.locator('form').filter({has:p.getByRole('button',{name:'Add duty',exact:true})});
 await form.getByLabel('Duty',{exact:true}).fill('Fictional sound duty');await form.getByLabel('Responsible worker’s login email').fill('not-registered@example.test');await form.getByLabel('Due by (Lagos time)').fill('2027-01-12T16:00');await form.getByRole('button',{name:'Add duty',exact:true}).click();
 await expect(form.getByRole('status')).toContainText('Duty not saved:');await expect(form.getByLabel('Duty',{exact:true})).toHaveValue('Fictional sound duty');
 await p.screenshot({path:`/tmp/hbg-service-setup-screenshots/setup-${width}-${reducedMotion}.png`,fullPage:true});
 isLead=false;await p.reload();await p.getByRole('button',{name:'Add a missing service',exact:true}).click();await p.getByLabel('Service name',{exact:true}).fill('Fictional coordinator service');await p.getByLabel('Date',{exact:true}).fill('2027-01-16');await p.getByLabel('Start time (Lagos time)',{exact:true}).fill('07:30');await p.getByRole('button',{name:'Save service',exact:true}).click();await expect(p.getByText(/Ask the Lead Pastor to appoint its coordinator/)).toBeVisible();await expect(p.getByRole('combobox',{name:'Service',exact:true})).not.toHaveValue(id(11));
 malformed=true;await p.reload();await expect(p.getByRole('alert').filter({hasText:'Service preparation could not load'})).toBeVisible();await expect(p.getByRole('button',{name:'Save coordinator',exact:true})).toHaveCount(0);malformed=false;
 allowed=false;await p.reload();await expect(p.getByRole('heading',{name:'Service preparation',exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Add a missing service',exact:true})).toHaveCount(0);
 assert.deepEqual(errors,[]);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await context.close();
 console.log(`PASS permission retry, native values, save lock, selected service, inline coordinator/duty errors, creator scope, malformed data and creation gate ${width}px ${reducedMotion}`);
}}finally{await browser.close();}
