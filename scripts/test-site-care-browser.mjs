// Fictional fixtures only; every external request intercepted.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3225';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin===base)return route.continue();
  if(url.hostname!=='placeholder.supabase.co')return route.abort();
  if(url.pathname.endsWith('/token'))return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'invalid_credentials',msg:'Invalid login credentials'})});
  return route.fulfill({status:200,contentType:'application/json',body:'[]'});
 });
 await page.goto(base+'/login');
 await page.getByLabel('Email address',{exact:true}).fill('fictional@example.test');
 await page.getByLabel('Password',{exact:true}).fill('fictional-password');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByText('Having trouble signing in? I can guide you.',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Email address',{exact:true})).toHaveValue('fictional@example.test');
 const prompt=await page.getByText('Having trouble signing in? I can guide you.',{exact:true}).boundingBox();
 const submit=await page.getByRole('button',{name:'Sign in',exact:true}).boundingBox();
 assert(prompt.y+prompt.height<submit.y,'Wordie prompt flows before submit, without overlap');
 await page.screenshot({path:'/tmp/hbg-proactive-h-'+width+'.png'});
 await page.getByRole('button',{name:'Guide me',exact:true}).click();
 await expect(page.getByRole('region',{name:'Ask Wordie'})).toBeVisible();
 await expect(page.getByText(/Use the email connected/)).toHaveCount(0); // Answers come from the sign-in steps.
 await expect(page.getByRole('region',{name:'Ask Wordie'})).toContainText('Forgot password');
 assert.equal(await page.locator('#ask-h-panel .wordie-avatar').evaluate(e=>getComputedStyle(e).animationName),'none');
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByRole('button',{name:'Guide me',exact:true})).toHaveCount(0);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('pulse-help',{detail:'upload'})));
 await expect(page.getByRole('button',{name:'Guide me',exact:true})).toHaveCount(0);
 await page.goto(base+'/programs');
 await expect(page.getByRole('heading',{name:'Past gathering',exact:true})).toBeVisible();
 await expect(page.getByText(/Registration is closed/)).toBeVisible();
 await expect(page.getByRole('link',{name:/Reserve Your Place/})).toHaveCount(0);
 await page.goto(base+'/connect?type=TRIBE%20X%20Registration');
 await expect(page.getByRole('option',{name:'TRIBE X Registration',exact:true})).toHaveCount(0);
 assert.deepEqual(errors,[]);
 console.log('PASS proactive sign-in help, frequency limit, public scope, reduced motion and expired event links at '+width+'px');
 await context.close();
}
const timed=await browser.newContext();
const timedPage=await timed.newPage();
await timedPage.clock.install({time:new Date('2030-01-01T00:00:00Z')});
await timedPage.route('**/*',route=>{
 const url=new URL(route.request().url());
 if(url.pathname==='/api/public-events')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'clock-fixture',name:'Fictional timed gathering',description:'Fictional event',event_date:'2030-01-01T00:02:00Z',event_ends_at:'2030-01-01T00:03:00Z',registration_closes_at:'2030-01-01T00:02:30Z',registration_link:'https://example.test/register',is_highlighted:true}])});
 return url.origin===base?route.continue():route.abort();
});
await timedPage.goto(base+'/programs',{waitUntil:'networkidle'});
await timedPage.clock.fastForward(60000);
await expect(timedPage.getByRole('heading',{name:'Fictional timed gathering',exact:true}).first()).toBeVisible();
await timedPage.clock.fastForward(60000);
await expect(timedPage.getByText('Happening now',{exact:true}).first()).toBeVisible();
await timedPage.clock.fastForward(30000);
await expect(timedPage.getByRole('link',{name:'Register for Fictional timed gathering (opens in a new tab)',exact:true})).toHaveCount(0);
await timedPage.clock.fastForward(30000);
await expect(timedPage.getByRole('heading',{name:'Fictional timed gathering',exact:true})).toHaveCount(0);
await timed.close();console.log('PASS open page refreshes new event, closes registration and expires promotion at deadlines');
const context=await browser.newContext({viewport:{width:1280,height:1000}});
const user={id:'00000000-0000-4000-8000-000000000001',email:'pastor@example.test',role:'authenticated',aud:'authenticated'};
const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
const page=await context.newPage();let saved;
await page.route('**/*',async route=>{
 const url=new URL(route.request().url()),endpoint=url.pathname.split('/').at(-1);
 if(url.origin===base)return route.continue();if(url.hostname!=='placeholder.supabase.co')return route.abort();
 const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 if(url.pathname==='/auth/v1/user')return reply(user);
 if(endpoint==='staff_workspace')return reply('pastor');
 if(endpoint==='staff_workspaces')return reply(['pastor']);
 if(endpoint==='profiles')return reply({full_name:'Fictional Pastor',role:'owner'});
 if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',training_emails:false,courses:[]});
 if(endpoint==='events' && route.request().method()==='POST'){saved=route.request().postDataJSON();return reply([]);}
 return reply([]);
});
await page.goto(base+'/admin?view=events');
await expect(page.getByRole('heading',{name:'Site care',exact:true})).toBeVisible();
await page.getByRole('button',{name:'Create event',exact:true}).click();
await page.getByPlaceholder('For example, Sunday service').fill('Fictional gathering');
await page.locator('input[type=datetime-local]').nth(2).fill('2030-01-01T09:00');
await page.getByRole('button',{name:'Create event',exact:true}).last().click();
await expect(page.getByText('Add a finish time so promotion can expire automatically.',{exact:true})).toBeVisible();
await page.getByLabel('Finish date and time (Lagos time)',{exact:true}).fill('2030-01-01T12:00');
await page.getByRole('button',{name:'Create event',exact:true}).last().click();
await expect(page.getByText('✓ "Fictional gathering" created.',{exact:true})).toBeVisible();
assert.equal(saved.event_ends_at,'2030-01-01T11:00:00.000Z');
assert.equal(saved.event_date,'2030-01-01T08:00:00.000Z');
assert.equal(saved.registration_closes_at,null);
console.log('PASS operator site-care view and required finish time save in WAT');
await context.close();
}finally{await browser.close();}
