// Fictional account and local-only fixtures. No ministry records or credentials.
// Checks the calm Pulse OS home and its menu at phone and desktop widths.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const { chromium,expect }=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3217';
assert.equal(new URL(base).hostname,'127.0.0.1');
const shots=process.env.SCREENSHOT_DIR || '/tmp/pulse-calm-home';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const user={id:'00000000-0000-4000-8000-000000000001',email:'worker@example.test',role:'authenticated',aud:'authenticated',user_metadata:{full_name:'Example Worker'}};
const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'test-only'].join('.');
try {
 for(const width of [390,1280]) for(const reducedMotion of ['reduce','no-preference']) {
  const ctx=await browser.newContext({viewport:{width,height:width<600?844:800},reducedMotion});
  await ctx.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer',user})),{user,token});
  const page=await ctx.newPage();
  const chosen=[];
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin===base) return route.continue();
   if(url.hostname!=='placeholder.supabase.co') return route.abort();
   const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   const endpoint=url.pathname.split('/').at(-1);
   if(url.pathname==='/auth/v1/user') return reply(user);
   if(endpoint==='staff_workspaces') return reply(['attendance','media']);
   if(endpoint==='staff_workspace') return reply('attendance');
   if(endpoint==='choose_staff_workspace') { chosen.push(request.postDataJSON().p_workspace); return reply('media'); }
   if(endpoint==='learning_journey_state') return reply({welcomed_at:null,training_emails:false,profile_complete:false,membership_reviewed:false,serving:false,courses:[]});
   if(endpoint==='pulse_help_guides') return reply([{guide:{id:'attendance',title:'Service attendance',summary:'Record a headcount',where:'Attendance',steps:['Choose the service.'],confirmation:'Saved',recovery:'Retry'}}]);
   return reply([]);
  });
  await page.goto(base+'/admin');
  await expect(page.getByRole('heading',{level:1})).toHaveText(/^Good (morning|afternoon|evening), Example$/);
  const wordie=page.locator('.wordie-greeting');
  await expect(wordie).toBeVisible();
  await expect(page.getByText(/I’m Wordie/).first()).toBeVisible();
  if(reducedMotion==='reduce') await expect(wordie).toHaveCSS('animation-name','none');
  else await expect(wordie).not.toHaveCSS('animation-name','none');
  const quick=page.getByRole('navigation',{name:'Quick links'});
  await expect(quick.getByRole('link',{name:'My next action'})).toHaveAttribute('href','/admin?view=next-action');
  await expect(quick.getByRole('link',{name:'My training'})).toHaveAttribute('href','/admin?view=training');
  for(const hidden of ['Getting started','Ask Wordie']) assert.equal(await page.getByText(hidden,{exact:true}).filter({visible:true}).count(),0,hidden+' on home');
  assert.equal(await page.getByLabel('My department').count(),0);
  // No welcome popup even for a worker who has not been welcomed yet.
  await page.waitForTimeout(500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const search=page.getByRole('searchbox',{name:'What do you need?'});
  await expect(search).toBeVisible();
  const menuButton=page.getByRole('button',{name:'Menu',exact:true});
  const box=await menuButton.boundingBox(); assert.ok(box.height>=44&&box.width>=44,'menu tap target');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'home overflows');
  if(reducedMotion==='reduce') await page.screenshot({path:`${shots}/home-${width}.png`});
  // Search finds a section this worker can open, including help guides.
  await search.fill('training');
  await expect(page.getByRole('list',{name:'Matches'}).getByRole('link',{name:'Training'})).toBeVisible();
  await search.fill('headcount');
  await expect(page.getByRole('list',{name:'Matches'}).getByRole('link',{name:/Service attendance/})).toBeVisible();
  if(reducedMotion==='reduce') await page.screenshot({path:`${shots}/search-${width}.png`});
  await search.fill('');
  // The menu lists only what this worker has, traps focus and closes on Escape.
  await menuButton.click();
  const sheet=page.getByRole('dialog',{name:'Menu'});
  await expect(sheet).toBeVisible();
  const nav=sheet.getByRole('navigation',{name:'Pulse OS menu'});
  for(const name of ['My next action','My department: Attendance','My department: Media','Service preparation','Training','Getting started','Help','My profile','Sign out']) await expect(nav.getByRole(name==='Getting started'||name==='Sign out'||name==='My department: Media'?'button':'link',{name,exact:true})).toBeVisible();
  for(const name of ['Pastor dashboard','My pastoral role','Marriage & Counselling','My member home']) assert.equal(await nav.getByText(name,{exact:true}).count(),0,name);
  if(reducedMotion==='reduce') await page.screenshot({path:`${shots}/menu-${width}.png`});
  for(let i=0;i<20;i++) await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('dialog')),true,'focus left the menu');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(menuButton).toBeFocused();
  // Getting started opens the welcome journey on request only.
  await menuButton.click();
  await sheet.getByRole('button',{name:'Getting started'}).click();
  await expect(page.getByRole('dialog',{name:/Welcome/})).toBeVisible();
  await page.keyboard.press('Escape');
  // Choosing another department switches it as before, then opens it with a Home link.
  await menuButton.click();
  await sheet.getByRole('button',{name:'My department: Media'}).click();
  await page.waitForURL(/view=media/);
  assert.deepEqual(chosen,['media']);
  // Existing deep links still open their own screens, each with one Home link.
  await page.goto(base+'/admin?view=attendance');
  await expect(page.getByRole('link',{name:'Home'})).toHaveAttribute('href','/admin');
  await expect(page.getByLabel('My department')).toBeVisible();
  await page.goto(base+'/admin?view=help');
  await expect(page.getByRole('heading',{name:'Help',exact:true})).toBeVisible();
  assert.equal(await page.getByRole('link',{name:'Home'}).count(),1);
  await ctx.close();
  console.log(`PASS calm home, search, menu and deep links at ${width}px (${reducedMotion})`);
 }
} finally { await browser.close(); }
