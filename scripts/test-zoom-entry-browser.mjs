// Public meeting availability only. All external requests are intercepted.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3226';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
 for(const width of [390,1280]){
 const page=await browser.newPage({viewport:{width,height:900}});let status='active';
 await page.route('**/*',route=>{
 const url=new URL(route.request().url());
 if(url.origin===base)return route.continue();
 if(url.hostname==='placeholder.supabase.co'&&url.pathname.endsWith('/public_live_meeting'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status,title:'Sunday service'})});
 return route.abort();
 });
 for(const path of ['/','/watch']){
 status='active';await page.goto(base+path);
 const join=page.getByRole('link',{name:/Join live on Zoom/});await expect(join).toBeVisible();await expect(join).toHaveAttribute('href','/live/join');await expect(join).toHaveAttribute('target','_blank');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 status='upcoming';await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(page.getByRole('link',{name:'Upcoming Zoom service'})).toHaveAttribute('href','/live');await expect(join).toHaveCount(0);
 status='inactive';await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(page.getByRole('link',{name:'Upcoming Zoom service'})).toHaveCount(0);await expect(join).toHaveCount(0);
 console.log(`PASS Zoom availability, safe join link, state refresh and overflow on ${path} at ${width}px`);
 }
 await page.close();
 }
}finally{await browser.close();}
