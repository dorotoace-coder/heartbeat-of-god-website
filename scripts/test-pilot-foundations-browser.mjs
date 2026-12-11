// Local-only synthetic accounts, with every remote request intercepted.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3221';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const user={id:'00000000-0000-4000-8000-000000000001',email:'worker@example.test',role:'authenticated',aud:'authenticated'};
const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
try {
 for(const width of [390,1280]) {
  const context=await browser.newContext({viewport:{width,height:844}});
  await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer',user})),{user,token});
  const page=await context.newPage();
  let selected='attendance',saved=null,attempts=0;
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),endpoint=url.pathname.split('/').at(-1);
   if(url.origin===base) return route.continue();
   if(url.hostname!=='placeholder.supabase.co') return route.abort();
   const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/auth/v1/user')return reply(user);
   if(endpoint==='staff_workspace')return reply(selected);
   if(endpoint==='staff_workspaces')return reply(['attendance','media']);
   if(endpoint==='choose_staff_workspace'){selected=request.postDataJSON().p_workspace;return reply(selected);}
   if(endpoint==='service_attendance_access')return reply({can_submit:true,can_schedule:false,can_correct:false});
   if(endpoint==='can_use_media_vault')return reply(true);
   if(endpoint==='shared_service_choices')return reply([]);
   if(endpoint==='congregation_people' && request.method()==='POST'){
    attempts++;
    if(attempts===3) return reply({code:'23514'},400);
    if(attempts===1){saved=request.postDataJSON();return route.abort();}
    assert.deepEqual(request.postDataJSON(),saved,'same payload and ID on retry');
    return reply({code:'23505'},409);
   }
   return reply([]);
  });
  await page.goto(base+'/admin?view=attendance');
  await expect(page.getByLabel('My department')).toBeVisible();
  await expect(page.getByRole('option',{name:'Treasury',exact:true})).toHaveCount(0);
  await page.getByLabel('My department').selectOption('media');
  await expect(page.getByRole('heading',{name:'Private Media Vault'})).toBeVisible();
  await page.getByLabel('My department').selectOption('attendance');
  await expect(page.getByRole('heading',{name:'Service attendance'})).toBeVisible();
  await page.getByText('Record a member or first-time visitor',{exact:true}).click();
  await page.getByLabel('Full name',{exact:true}).fill('Fictional Visitor');
  await page.getByLabel('Phone (optional)',{exact:true}).fill('08000000000');
  await page.getByRole('button',{name:'Save person',exact:true}).click();
  await expect(page.getByRole('button',{name:'Retry save',exact:true})).toBeVisible();
  await expect(page.getByLabel('Full name',{exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Retry save',exact:true}).click();
  await expect(page.getByText('Person recorded.',{exact:true})).toBeVisible();
  assert.equal(attempts,2);
  assert.equal(saved.full_name,'Fictional Visitor');
  assert.equal(saved.phone,'08000000000');
  await page.getByLabel('Full name',{exact:true}).fill('   ');
  await page.getByRole('button',{name:'Save person',exact:true}).click();
  await expect(page.getByText('Check the name and date, then save again.',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Full name',{exact:true})).toBeEnabled();
  await page.screenshot({path:'/private/tmp/pulse-pilot-'+width+'.png'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await context.close();
  console.log('PASS department switching, restricted menu and interrupted person-save recovery at '+width+'px');
 }
}finally{await browser.close();}
