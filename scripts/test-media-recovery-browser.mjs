// Fictional public recordings; all external requests intercepted. No production writes.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base='http://127.0.0.1:3227';
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{for(const width of [390,1280])for(const path of ['/media','/watch']){
 const context=await browser.newContext({viewport:{width,height:1000}});const page=await context.newPage();let recovered=false;let requestCount=0;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin===base)return route.continue();
  if(url.hostname==='placeholder.supabase.co'&&url.pathname==='/rest/v1/sermons'){
   assert.equal(url.searchParams.get('publication_status'),'eq.published');requestCount++;
   if(!recovered){await new Promise(r=>setTimeout(r,15000));try{await route.abort();}catch{}return;}
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'fictional',title:'Example recording',preacher:'Example speaker',youtube_url:'https://www.youtube.com/watch?v=abcdefghijk',date_preached:'2026-12-01'}])});
  }
  return route.abort();
 });
 await page.goto(base+path);await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible({timeout:16000});
 await expect(page.getByLabel('Loading messages')).toHaveCount(0);
 recovered=true;await page.getByRole('button',{name:'Try again',exact:true}).click();
 await expect(page.getByText('Example recording',{exact:true}).first()).toBeVisible();
 assert.equal(requestCount,2);await expect(page.getByRole('button',{name:'Try again',exact:true})).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 console.log(`PASS ${path} ${width}px: hung request stops, retry recovers, published-only query retained`);await context.close();
}}finally{await browser.close();}
