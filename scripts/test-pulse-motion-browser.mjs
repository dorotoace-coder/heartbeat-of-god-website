// Fictional fixtures only. Build with the localhost server in tests/motion/serve-fixture.cjs.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium, expect } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3240';
assert.equal(new URL(base).hostname, '127.0.0.1');
const fixture = 'http://127.0.0.1:3241';
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const screenshots = process.env.MOTION_SCREENSHOTS || '/tmp/hbg-motion-screenshots';
await mkdir(screenshots,{recursive:true});
try {
 for (const width of [390,1280]) for (const reducedMotion of ['no-preference','reduce']) {
  const context = await browser.newContext({viewport:{width,height:900},reducedMotion});
  const user={id:'00000000-0000-4000-8000-000000000001',email:'pastor@example.test',role:'authenticated',aud:'authenticated'};
  const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
  await context.addInitScript(({user,token,base})=>{if(location.origin===base)localStorage.setItem('sb-127-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'}));},{user,token,base});
  console.log(`START ${width} ${reducedMotion}`);const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  let prayers=0, treasuryQueries=0, workspace='pastor';
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);
   if(url.origin===base)return route.continue();
   if(url.origin!==fixture)return route.abort();
   const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/auth/v1/user')return reply(user);
   if(endpoint==='staff_workspace')return reply(workspace);
   if(endpoint==='staff_workspaces')return reply([workspace]);
   if(endpoint==='profiles')return reply({full_name:'Example',role:'owner'});
   if(endpoint==='treasury_portal_access')return reply([]);
   if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
   if(endpoint==='treasury_income'||endpoint==='treasury_cash_deposits')treasuryQueries++;
   if(req.method()==='HEAD')return route.fulfill({status:200,headers:{'content-range':'0-0/9','access-control-expose-headers':'content-range'},body:''});
   if(endpoint==='prayer_wall_pray'){prayers++;return reply(3);}
   return route.continue();
  });
  for (const path of ['/','/daily-word','/daily-word/fixture-word','/prayer-wall','/give?success=1','/partnership','/media','/ilpc','/admin?view=pastor']) {
   console.log(`CHECK ${path}`);await page.goto(base+path);await page.waitForTimeout(600);
   if(path==='/') {
    const verse=page.getByText('“Be still, and know that I am God.”',{exact:true}).last();await verse.scrollIntoViewIfNeeded();await expect(verse).toBeVisible();
    assert.equal(await verse.evaluate(el=>{for(let node=el;node;node=node.parentElement)if(getComputedStyle(node).opacity==='0')return false;return true;}),true,'Scripture must not be hidden by an ancestor');
    if(reducedMotion==='reduce')assert.equal(await page.locator('[data-pulse-motion] [style*="transform"]').count(),0);
   }
   if(path.startsWith('/daily-word')) {
    const verse=page.locator('[data-motion="verse"]').filter({hasText:'Be still, and know that I am God.'}).first();await verse.scrollIntoViewIfNeeded();await expect(verse).toBeVisible();
    if(reducedMotion==='reduce')assert.equal(await verse.locator('[aria-hidden]').count(),0);
   }
   if(path==='/prayer-wall') {
    await expect(page.getByText('Fictional request for testing only.')).toBeVisible();
    const button=page.getByRole('button',{name:/I prayed/});await button.scrollIntoViewIfNeeded();await button.click();await expect(page.getByRole('button',{name:/You prayed.*3/})).toBeDisabled();assert.equal(prayers,1);
    if(reducedMotion==='reduce')await expect(page.locator('img[src="/icons/lordicon/heart.svg"]')).toBeVisible();
   }
   if(path.startsWith('/give')) {
    const selection=page.getByText(/Selected gift/).first();await selection.scrollIntoViewIfNeeded();await expect(selection).toBeVisible();
    await page.getByRole('button',{name:'₦25,000',exact:true}).click();
    await expect(selection.locator('[aria-hidden] span')).toHaveText('25,000.00');
    if(reducedMotion==='no-preference'){await page.emulateMedia({reducedMotion:'reduce'});await expect(selection.locator('[aria-hidden] span')).toHaveText('25,000.00');await page.emulateMedia({reducedMotion});await expect(selection.locator('[aria-hidden] span')).toHaveText('25,000.00');}
    assert.equal(await page.locator('canvas').count(),0,'URL success flag must not fire confetti');
   }
   if(path==='/partnership'||path==='/ilpc')assert.equal(await page.locator('[role="progressbar"], [data-testid="dotted-map"]').count(),0);
   if(path==='/media') {
    const trigger=page.getByRole('button',{name:'Play featured recording: Local fixture recording'});await trigger.scrollIntoViewIfNeeded();await trigger.click();
    await expect(page.getByRole('dialog',{name:'Local fixture recording'})).toBeVisible();await expect(page.locator('dialog iframe')).toHaveAttribute('src',/youtube-nocookie/);
    await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await expect(trigger).toBeFocused();await expect(page.locator('dialog iframe')).toHaveCount(0);
   }
   if(path==='/admin?view=pastor') {
    await expect(page.getByRole('heading',{name:'Communications and site care'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Media awaiting review',exact:true})).toBeVisible();
    assert.equal(treasuryQueries,0);await expect(page.getByRole('heading',{name:'Collections to confirm',exact:true})).toHaveCount(0);
    const flow=page.getByRole('region',{name:'Communications and site care'});await flow.scrollIntoViewIfNeeded();
    await expect(flow.locator('svg path[d]').first()).toBeAttached();if(reducedMotion==='reduce')assert.equal(await flow.locator('linearGradient').count(),0);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`overflow ${path}`);
   await page.screenshot({path:`${screenshots}/${path.replaceAll(/[^a-z]/gi,'-')||'home'}-${width}-${reducedMotion}.png`});
   console.log(`PASS ${path} ${width}px ${reducedMotion}`);
  }
  workspace='media';await page.goto(base+'/admin');await expect(page.getByRole('heading',{name:'Communications and site care'})).toHaveCount(0);
  assert.deepEqual(errors,[]);await context.close();
 }
} finally {await browser.close();}
