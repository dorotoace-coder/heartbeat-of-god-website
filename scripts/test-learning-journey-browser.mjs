// Fictional signed-in learner; all external requests intercepted.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3223';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
 for(const width of [390,1280]) {
  const context=await browser.newContext({viewport:{width,height:844}});
  const user={id:'00000000-0000-4000-8000-000000000001',email:'learner@example.test',aud:'authenticated',role:'authenticated'};
  const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
  await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
  let state={welcomed_at:null,training_emails:false,profile_complete:false,membership_reviewed:false,serving:false,courses:[]};
  const errors=[];
  const page=await context.newPage(); page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),endpoint=url.pathname.split('/').at(-1);
   if(url.origin===base)return route.continue();
   if(url.hostname!=='placeholder.supabase.co')return route.abort();
   const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/auth/v1/user')return reply(user);
   if(endpoint==='learning_journey_state')return reply(state);
   if(endpoint==='learning_journey_update'){
    const body=route.request().postDataJSON();
    if(body.p_dismiss)state.welcomed_at='2026-12-03';
    if(body.p_training_emails!==null)state.training_emails=body.p_training_emails;
    return reply(null);
   }
   if(endpoint==='staff_workspace')return reply('member');
   if(endpoint==='staff_workspaces')return reply([]);
   if(endpoint==='training_access')return reply({allowed:true,pastor:false});
   if(endpoint==='pastorate_is_lead')return reply(false);
   return reply([]);
  });
  await page.goto(base+'/admin');
  const quick=page.getByRole('navigation',{name:'Quick links'});
  await expect(quick.getByRole('link',{name:'My profile'})).toHaveAttribute('href','/admin?view=profile');
  await expect(quick.getByRole('link',{name:'My training'})).toHaveAttribute('href','/admin?view=training');
  await page.goto(base+'/admin?view=overview');
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByText(/You need permission to open that page/)).toHaveCount(0);
  await expect(dialog.locator('img')).toHaveCount(0);
  await expect(dialog.getByText('1 Peter 4:10')).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Continue'})).toBeInViewport();
  assert.equal(state.training_emails,false);
  await page.screenshot({path:'/tmp/hbg-welcome-card-'+width+'.png'});
  await dialog.locator('summary').click();
  const consent=dialog.getByRole('checkbox'); await expect(consent).not.toBeChecked();
  await consent.click(); await expect(dialog.getByText('Training emails enabled.',{exact:true})).toBeVisible();
  assert.equal(state.training_emails,true);
  await dialog.getByRole('button',{name:'Continue',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.reload(); await expect(page.getByRole('button',{name:'Getting started',exact:true})).toBeVisible();
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button',{name:'Getting started',exact:true}).click(); await expect(dialog).toBeVisible();
  await dialog.locator('summary').click();
  await dialog.getByRole('checkbox').click(); await expect(dialog.getByText('Training emails turned off.',{exact:true})).toBeVisible();
  assert.equal(state.training_emails,false);
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible();
  state.welcomed_at=null;
  await page.goto(base+'/admin?view=training&course=media');
  await expect(page.getByRole('button',{name:'Getting started',exact:true})).toBeVisible();
  await expect(dialog).not.toBeVisible();
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'/tmp/hbg-welcome-journey-'+width+'.png',fullPage:true});
  await context.close(); console.log('PASS first welcome, consent, dismissal, reopen and unobstructed training link at '+width+'px');
 }
}finally{await browser.close();}
