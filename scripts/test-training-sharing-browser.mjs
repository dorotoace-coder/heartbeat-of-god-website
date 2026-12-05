// Local-only sign-in and sharing fixtures. Every external request is intercepted.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3222';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const user={id:'00000000-0000-4000-8000-000000000001',email:'worker@example.test',role:'authenticated',aud:'authenticated'};
const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
const session={access_token:token,refresh_token:'fixture',expires_in:3600,expires_at:Date.now()/1000+3600,token_type:'bearer',user};
function moduleRow(id) {
 const content={id,title:'Fictional '+id,summary:'Synthetic teaching',lessons:[{id:'one',title:'Fictional lesson',objective:'Practise',paragraphs:['Fictional teaching'],reflection:'Reflect',scripture:[{reference:'Example 1',version:'KJV',text:'Fictional placeholder'}]}],
 role:{duties:['Serve'],boundaries:['Ask'],reportsTo:'Leader'},standards:['Prepare'],
 scripts:Array.from({length:5},(_,i)=>({situation:'Example '+i,words:'Example response'})),
 drills:[{situation:'Example',wrong:'Wrong',right:'Right'}],checklist:{before:['Prepare'],after:['Review']},
 quiz:Array.from({length:3},(_,i)=>({id:'q'+i,question:'Example question',options:['One','Two'],correctIndex:1,explanation:'Example'})),
 testimony:{kind:'placeholder',text:'Fictional placeholder'}};
 return {id,revision:1,status:'published',content,updated_at:'2026-12-03T00:00:00Z'};
}
try {
 for(const width of [390,1280]) {
  const context=await browser.newContext({viewport:{width,height:844}});
  await context.addInitScript(()=>{
   Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.sharedTrainingLink=value;}}});
  });
  const page=await context.newPage();
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),endpoint=url.pathname.split('/').at(-1);
   if(url.origin===base)return route.continue();
   if(url.hostname!=='placeholder.supabase.co')return route.abort();
   const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   if(endpoint==='token')return reply(session);
   if(url.pathname==='/auth/v1/user')return reply(user);
   if(endpoint==='staff_workspace')return reply('media');
   if(endpoint==='staff_workspaces')return reply(['media']);
   if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',training_emails:false,courses:[{id:'media',title:'Fictional media',revision:1,read:1,lessons:1,quiz_passed:true,approved:true,email_status:'sent'}]});
   if(endpoint==='training_access')return reply({allowed:true,pastor:false});
   if(endpoint==='training_modules')return reply([moduleRow('foundation'),moduleRow('media')]);
   if(endpoint==='pastorate_is_lead')return reply(false);
   return reply([]);
  });
  await page.goto(base+'/admin?view=training&course=media');
  await page.waitForURL('**/login?callbackUrl=*');
  assert.equal(new URL(page.url()).searchParams.get('callbackUrl'),'/admin?view=training&course=media');
  await page.getByLabel('Email address',{exact:true}).fill(user.email);
  await page.getByLabel('Password',{exact:true}).fill('fictional-test-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.waitForURL('**/admin?view=training&course=media');
  await expect(page.getByRole('heading',{name:'Fictional media',exact:true})).toBeVisible();
  await expect(page.getByText('1 of 1 lessons recorded · Course approved — congratulations!',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Share training link',exact:true}).click();
  await expect(page.getByText('Training link copied. Paste it into your message.',{exact:true})).toBeVisible();
  assert.equal(await page.evaluate(()=>window.sharedTrainingLink),base+'/admin?view=training&course=media');
  if(width<500) await page.getByLabel('Choose your training').selectOption('foundation');
  else await page.getByRole('navigation',{name:'Training modules'}).getByRole('button',{name:'Foundation School',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Fictional foundation · Student lessons',exact:true})).toBeVisible();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('unavailable');}}}));
  await page.getByRole('button',{name:'Share training link',exact:true}).click();
  await expect(page.getByLabel('Training link',{exact:true})).toHaveValue(base+'/admin?view=training&course=foundation');
  await page.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{throw new DOMException('cancelled','AbortError');}}));
  await page.getByRole('button',{name:'Share training link',exact:true}).click();
  await expect(page.getByLabel('Training link',{exact:true})).toHaveCount(0);
  await page.goto(base+'/admin?view=training&course=treasury');
  await expect(page.getByText('This training is unavailable to your account.',{exact:false})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Fictional media',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Share training link',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Open my available training'}).click();
  await expect(page.getByRole('heading',{name:'Fictional foundation · Student lessons',exact:true})).toBeVisible();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await context.close();
  console.log('PASS sign-in return, exact course, copy, manual fallback, cancelled sharing and unavailable course at '+width+'px');
 }
}finally{await browser.close();}
