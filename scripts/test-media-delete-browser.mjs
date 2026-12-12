// Fictional Pastor session only; external requests are intercepted.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3226';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
 for(const width of [390,1280]) {
 const context=await browser.newContext({viewport:{width,height:900}});
 const user={id:'00000000-0000-4000-8000-000000000001',email:'pastor@example.test',aud:'authenticated',role:'authenticated'};
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'fixture'].join('.');
 await context.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer'})),{user,token});
 const page=await context.newPage(); let mode='denied',deletes=0;
 let items=[{id:'00000000-0000-4000-8000-000000000002',title:'Fictional test video',preacher:'Example',category:'Teaching'}];
 await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url()),endpoint=url.pathname.split('/').at(-1);
 if(url.origin===base)return route.continue();
 if(url.hostname!=='placeholder.supabase.co')return route.abort();
 const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(url.pathname==='/auth/v1/user')return reply(user);
 if(endpoint==='can_use_media_vault')return reply(true);
 if(endpoint==='staff_workspace')return reply('pastor');
 if(endpoint==='staff_workspaces')return reply(['pastor']);
 if(endpoint==='profiles')return reply({full_name:'Example Pastor',role:'owner'});
 if(endpoint==='learning_journey_state')return reply({welcomed_at:'2026-12-03',courses:[]});
 if(endpoint==='sermons'){
 if(req.method()==='DELETE'){
 deletes++;
 assert.equal(url.searchParams.get('select'),'id');
 if(mode==='denied')return reply([]);
 if(mode==='dependency')return reply({code:'23503',message:'Referenced'},409);
 const deleted=items.map(({id})=>({id}));items=[];return reply(deleted);
 }
 return reply(items);
 }
 return reply([]);
 });
 await page.goto(base+'/admin?view=media');
 await page.getByRole('button',{name:'Sermons',exact:true}).click();
 const button=page.getByRole('button',{name:'Delete Fictional test video',exact:true});
 await expect(button).toBeVisible();
 // Deleting asks first in a page dialog: Cancel keeps the sermon, Delete removes it.
 const ask=page.getByRole('dialog',{name:'Delete this sermon? This can’t be undone.'});
 const confirmDelete=async()=>{await button.click();await expect(ask).toBeVisible();await ask.getByRole('button',{name:'Delete',exact:true}).click();await expect(ask).toBeHidden();};
 await button.click();await expect(ask).toBeVisible();await ask.getByRole('button',{name:'Cancel',exact:true}).click();await expect(ask).toBeHidden();assert.equal(deletes,0);
 await confirmDelete();await expect(page.getByText(/No video was deleted/)).toBeVisible();
 await expect(button).toBeVisible();assert.equal(deletes,1);
 mode='dependency';await confirmDelete();await expect(page.getByText(/Choose a different featured video/)).toBeVisible();await expect(button).toBeVisible();
 mode='success';await confirmDelete();await expect(page.getByText('"Fictional test video" deleted from the media library.',{exact:true})).toBeVisible();await expect(button).toHaveCount(0);
 await page.reload();await page.getByRole('button',{name:'Sermons',exact:true}).click();await expect(page.getByRole('heading',{name:'Fictional test video'})).toHaveCount(0);
 console.log('PASS cancellation, zero-row failure, dependency guidance, confirmed removal and reload at '+width+'px');
 await context.close();
 }
} finally {await browser.close();}
