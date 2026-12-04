// Run against a local build using placeholder URL/key. No real data or YouTube calls.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3226';assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{for(const width of [390,1280]){
 const page=await browser.newPage({viewport:{width,height:900}});let published=true;
 const recording={id:'00000000-0000-4000-8000-000000000001',title:'Curated fictional recording',preacher:'Example',category:'General',date_preached:'2026-01-06',youtube_url:'https://youtu.be/abcdefghijk',publication_status:'published'};
 await page.route('**/*',route=>{
 const url=new URL(route.request().url());if(url.origin===base)return route.continue();
 if(url.hostname==='placeholder.supabase.co'){
 if(url.pathname.endsWith('/sermons')){
 assert.equal(url.searchParams.get('publication_status'),'eq.published');
 return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(published?[recording]:[])});
 }
 return route.fulfill({status:200,contentType:'application/json',body:'[]'});
 }
 return route.abort();
 });
 for(const path of ['/','/media','/watch']){
 published=true;await page.goto(base+path);await expect(page.getByText(recording.title,{exact:true}).first()).toBeVisible();
 await expect(page.getByText('Fresh Uploads',{exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:/Latest from HBG TV/})).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 published=false;await page.reload();await expect(page.getByText(recording.title,{exact:true})).toHaveCount(0);
 console.log(`PASS published-only library and withdrawal after refresh on ${path} at ${width}px`);
 }
 await page.close();
}}finally{await browser.close();}
