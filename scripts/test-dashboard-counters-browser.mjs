// Fictional counts/accounts only; all provider calls intercepted.
import assert from 'node:assert/strict';const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const base='http://127.0.0.1:3230';const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{for(const width of [390,1280])for(const treasury of [true,false]){
 const context=await browser.newContext({viewport:{width,height:1000}});const user={id:'00000000-0000-4000-8000-000000000001',email:'pastor@example.test',aud:'authenticated',role:'authenticated'};const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
 await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
 const page=await context.newPage();let count=9;let treasuryQueries=0;
 await page.route('**/*',route=>{const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);if(url.origin===base)return route.continue();if(url.hostname!=='placeholder.supabase.co')return route.abort();
 const reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 if(url.pathname==='/auth/v1/user')return reply(user);
 if(endpoint==='staff_workspace')return reply('pastor');if(endpoint==='staff_workspaces')return reply(['pastor']);if(endpoint==='profiles')return reply({full_name:'Example',role:'owner'});
 if(endpoint==='treasury_portal_access')return reply(treasury?[{office:'pastor'}]:[]);
 if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
 if(endpoint==='treasury_income'||endpoint==='treasury_cash_deposits')treasuryQueries++;
 if(req.method()==='HEAD')return route.fulfill({status:200,headers:{'content-range':`0-0/${count}`,'access-control-expose-headers':'content-range'},body:''});
 return reply([]);
 });
 await page.goto(base+'/admin?view=pastor');const queue=page.getByRole('link').filter({has:page.getByRole('heading',{name:'Media awaiting review',exact:true})});
 await expect(queue.locator('.hbg-counter__sr')).toHaveText('9');count=10;await page.getByRole('button',{name:'Refresh counts',exact:true}).click();await expect(queue.locator('.hbg-counter__sr')).toHaveText('10');
 if(!treasury){assert.equal(treasuryQueries,0);await expect(page.getByRole('heading',{name:'Collections to confirm',exact:true})).toHaveCount(0);}
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);console.log(`PASS dashboard refresh and Treasury boundary ${width}px treasury=${treasury}`);await context.close();
}}finally{await browser.close();}
