// Fictional schedule/session only. No invitations or messages are sent.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3226';assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
 for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:1000},timezoneId:'America/Winnipeg'});
 await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copiedWelcomeUrl=value;}}}));
 const page=await context.newPage();await page.clock.install({time:new Date('2026-12-04T12:00:00Z')});
 let meeting={title:'Sunday service',status:'upcoming',starts_at:'2026-12-06T08:00:00Z',opens_at:'2026-12-06T07:45:00Z'};
 await page.route('**/*',route=>{
 const url=new URL(route.request().url());if(url.origin===base)return route.continue();
 if(url.hostname==='placeholder.supabase.co')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(url.pathname.endsWith('/public_live_meeting')?meeting:[])});
 return route.abort();
 });
 await page.goto(base+'/live');
 await expect(page.getByRole('heading',{name:'A place is waiting for you.'})).toBeVisible();
 await expect(page.locator('time[datetime="2026-12-06T08:00:00Z"]')).toContainText(/9:00.*WAT/);
 await expect(page.locator('time[datetime="2026-12-06T07:45:00Z"]')).toContainText(/8:45.*WAT/);
 await expect(page.getByRole('link',{name:/Join live on Zoom/})).toHaveCount(0);
 const whatsapp=await page.getByRole('link',{name:/Share on WhatsApp/}).getAttribute('href');
 assert.ok(whatsapp.includes(encodeURIComponent('https://heartbeatofgod.ca/live')));assert.ok(!whatsapp.includes('pwd='));
 await page.getByRole('button',{name:'Copy link',exact:true}).click();assert.equal(await page.evaluate(()=>window.copiedWelcomeUrl),'https://heartbeatofgod.ca/live');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(100);
 await page.locator("#main-content").screenshot({path:`/tmp/hbg-live-welcome-${width}.png`,animations:"disabled"});
 meeting={...meeting,status:'active'};await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(page.getByRole('link',{name:/Join live on Zoom/})).toHaveAttribute('href','/live/join');
 meeting={...meeting,status:'upcoming',starts_at:'2026-01-01T08:00:00Z'};await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(page.getByText('The next date will be announced here.')).toBeVisible();await expect(page.getByRole('link',{name:/Join live on Zoom/})).toHaveCount(0);
 console.log(`PASS welcome schedule, WAT, public-page sharing, host opening refresh and stale-date handling at ${width}px`);
 await context.close();
 }
 const context=await browser.newContext({viewport:{width:1280,height:1000}});
 const user={id:'00000000-0000-4000-8000-000000000001',email:'pastor@example.test',aud:'authenticated',role:'authenticated'};
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
 await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
 let fail=true,saved;
 const page=await context.newPage();
 await page.route('**/*',route=>{
 const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);if(url.origin===base)return route.continue();
 if(url.hostname!=='placeholder.supabase.co')return route.abort();
 const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(url.pathname==='/auth/v1/user')return reply(user);
 if(endpoint==='staff_workspace')return reply('pastor');if(endpoint==='staff_workspaces')return reply(['pastor']);
 if(endpoint==='profiles')return reply({full_name:'Example Pastor',role:'owner'});
 if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
 if(endpoint==='live_meetings'){
 if(req.method()==='PATCH'){if(fail){fail=false;return reply({message:'Disconnected'},500);}saved=req.postDataJSON();return reply([{program:'sunday'}]);}
 return reply([{program:'sunday',title:'Sunday service',status:'upcoming',audience:'public',invitation_url:'https://zoom.us/j/1234567890?pwd=example',starts_at:null,opens_at:null}]);
 }
 return reply([]);
 });
 await page.goto(base+'/admin?view=live');
 await page.getByLabel('Service date and start time (Lagos time)').fill('2026-12-06T09:00');
 await page.getByLabel('Planned Zoom opening (Lagos time)').fill('2026-12-06T08:45');
 await page.getByRole('button',{name:'Save Sunday service',exact:true}).click();
 await expect(page.getByText(/Meeting could not be saved/)).toBeVisible();await expect(page.getByLabel('Service date and start time (Lagos time)')).toHaveValue('2026-12-06T09:00');
 await page.getByRole('button',{name:'Save Sunday service',exact:true}).click();await expect(page.getByText(/Meeting saved/)).toBeVisible();
 assert.equal(saved.starts_at,'2026-12-06T08:00:00.000Z');assert.equal(saved.opens_at,'2026-12-06T07:45:00.000Z');assert.equal(saved.status,'upcoming');
 console.log('PASS Pastor schedule editing, retry preservation and no automatic activation');
 await context.close();
}finally{await browser.close();}
