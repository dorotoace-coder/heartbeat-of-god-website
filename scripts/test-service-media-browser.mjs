// Fictional sessions and intercepted external requests; never uses production data.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3226';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
 for(const width of [390,1280]) for(const workspace of ['attendance','treasury','media','pastor']) {
 const context=await browser.newContext({viewport:{width,height:900}});
 const user={id:'00000000-0000-4000-8000-000000000001',email:'worker@example.test',aud:'authenticated',role:'authenticated'};
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
 await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
 let services=[],recordings=[],failService=true,failRecording=true,failWithdrawal=true;
 const page=await context.newPage(),errors=[];page.on('dialog',dialog=>dialog.accept());page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);
 if(url.origin===base)return route.continue();
 if(url.hostname!=='placeholder.supabase.co')return route.abort();
 const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(url.pathname==='/auth/v1/user')return reply(user);
 if(endpoint==='staff_workspace')return reply(workspace);
 if(endpoint==='staff_workspaces')return reply([workspace]);
 if(endpoint==='can_use_media_vault')return reply(['media','pastor'].includes(workspace));
 if(endpoint==='can_add_pulse_service')return reply(true);
 if(endpoint==='shared_service_choices')return reply(services);
 if(endpoint==='add_pulse_service'){
 const body=req.postDataJSON();
 if(failService){failService=false;return reply({message:'Connection interrupted'},500);}
 const existing=services.find(s=>s.service_date===body.p_date&&s.service_time.slice(0,5)===body.p_time);
 const service=existing||{id:'00000000-0000-4000-8000-000000000002',title:body.p_title,service_date:body.p_date,service_time:body.p_time+':00'};
 if(!existing)services.push(service);return reply({service,existing:!!existing});
 }
 if(endpoint==='service_attendance_access')return reply({can_submit:true,can_schedule:false,can_correct:false});
 if(endpoint==='treasury_portal_access')return reply([{church_id:'00000000-0000-4000-8000-000000000003'}]);
 if(endpoint==='profiles')return reply({full_name:'Example Pastor',role:'owner'});
 if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
 if(endpoint==='sermons'){
 if(req.method()==='POST'){
 if(failRecording){failRecording=false;return reply({message:'Disconnected'},500);}
 const data=req.postDataJSON();recordings.push({id:'00000000-0000-4000-8000-000000000004',...data});return reply({id:recordings[0].id});
 }
 if(req.method()==='PATCH'){const change=req.postDataJSON();if(change.publication_status==='draft'&&failWithdrawal){failWithdrawal=false;return reply({message:'Disconnected'},500);}Object.assign(recordings[0],change);return reply({id:recordings[0].id,publication_status:recordings[0].publication_status});}
 return reply(url.searchParams.get("publication_status")==="eq.published"?recordings.filter(row=>row.publication_status==="published"):recordings);
 }
 return reply([]);
 });
 await page.goto(base+(workspace==='pastor'?'/admin?view=media':'/admin?view='+workspace));
 if(['media','pastor'].includes(workspace)){
 await page.getByRole('button',{name:'Website recordings',exact:true}).click();
 await page.getByRole('button',{name:'Add recording',exact:true}).first().click();
 await page.getByLabel('Title',{exact:true}).fill('Example recording');
 await page.getByLabel('Video link',{exact:true}).fill('https://youtu.be/abcdefghijk');
 }
 if(workspace==='attendance')for(const name of ['Men','Women','Children','First-timers']){await expect(page.getByLabel(name,{exact:true})).toBeVisible();await expect(page.getByLabel(name,{exact:true})).toBeDisabled();}
 const add=page.getByRole('button',{name:'Add service',exact:true});await expect(add).toBeVisible();await add.click();
 await page.getByLabel('Service name',{exact:true}).fill('Example service');
 await page.getByLabel('Date',{exact:true}).fill('2026-01-06');
 await page.getByLabel('Start time (WAT)',{exact:true}).fill('10:00');
 await page.getByRole('button',{name:'Save service',exact:true}).click();
 await expect(page.getByText(/Could not save the service/)).toBeVisible();
 await expect(page.getByLabel('Service name',{exact:true})).toHaveValue('Example service');
 await page.getByRole('button',{name:'Save service',exact:true}).click();
 await expect(page.getByText('Service saved and selected.',{exact:true})).toBeVisible();
 const serviceSelect=page.getByRole('combobox').filter({has:page.locator('option[value="00000000-0000-4000-8000-000000000002"]')});
 await expect(serviceSelect).toHaveValue(services[0].id);
 if(workspace==='attendance')for(const name of ['Men','Women','Children','First-timers'])await expect(page.getByLabel(name,{exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Add service',exact:true}).click();
 await page.getByLabel('Service name',{exact:true}).fill('Another title');
 await page.getByLabel('Date',{exact:true}).fill('2026-01-06');
 await page.getByLabel('Start time (WAT)',{exact:true}).fill('10:00');
 await page.getByRole('button',{name:'Save service',exact:true}).click();
 await expect(page.getByText(/A service already exists at that time/)).toBeVisible();assert.equal(services.length,1);
 if(workspace==='attendance'){
 services[0].recorded=true;await page.reload();
 await page.getByRole('combobox').first().selectOption(services[0].id);
 for(const name of ['Men','Women','Children','First-timers']){await expect(page.getByLabel(name,{exact:true})).toBeVisible();await expect(page.getByLabel(name,{exact:true})).toBeDisabled();await expect(page.getByLabel(name,{exact:true})).toHaveValue('');}
 await expect(page.getByText(/already has a saved headcount/)).toBeVisible();
 }
 if(['media','pastor'].includes(workspace)){
 const dialog=page.getByRole('dialog');
 if(workspace==='media')await expect(dialog.getByRole('button',{name:'Publish',exact:true})).toHaveCount(0);
 await dialog.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(dialog.getByText(/recording could not be saved/)).toBeVisible();
 await expect(dialog.getByLabel('Title',{exact:true})).toHaveValue('Example recording');
 await dialog.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 assert.equal(recordings[0].publication_status,'draft');assert.equal(recordings[0].pulse_service_id,services[0].id);
 await page.getByRole('button',{name:'Add recording',exact:true}).first().click();
 await page.getByLabel('Title',{exact:true}).fill('Duplicate');await page.getByLabel('Video link',{exact:true}).fill('https://youtube.com/watch?v=abcdefghijk');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByText(/already in the library/)).toBeVisible();assert.equal(recordings.length,1);
 await page.getByRole('button',{name:'Close',exact:true}).click();
 if(workspace==='pastor'){
 await page.getByRole('heading',{name:'Example recording'}).locator('..').getByRole('button').click();
 await page.getByRole('button',{name:'Edit Details',exact:true}).click();
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);assert.equal(recordings[0].publication_status,'published');
 const original=recordings[0].youtube_url;
 await page.getByRole('button',{name:'Remove from website',exact:true}).click();
 await expect(page.getByText(/Could not remove this recording/)).toBeVisible();assert.equal(recordings[0].publication_status,'published');
 await page.getByRole('button',{name:'Remove from website',exact:true}).click();
 await expect(page.getByText(/Removed from the website/)).toBeVisible();assert.equal(recordings[0].publication_status,'draft');assert.equal(recordings[0].youtube_url,original);
 await page.goto(base+'/media');await expect(page.getByText('Example recording',{exact:true})).toHaveCount(0);
 }
 }
 assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:`/tmp/hbg-service-media-${workspace}-${width}.png`});
 console.log(`PASS ${workspace} at ${width}px: service retry, auto-selection, duplicate reuse${['media','pastor'].includes(workspace)?', private draft retry and duplicate video warning':''}${workspace==='pastor'?', explicit publication':''}`);
 await context.close();
 }
}finally{await browser.close();}
