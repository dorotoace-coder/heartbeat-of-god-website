// Simulate cached server HTML with no active pathname. Local only; no real records.
import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3240';assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{for(const width of [390,1280])for(const reducedMotion of ['reduce','no-preference']){
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());if(url.origin!==base)return route.abort();
  if(request.isNavigationRequest()&&url.pathname==='/'){
   const response=await route.fetch();let body=await response.text();
   body=body.replace(/<span class="absolute inset-x-3\.5 -bottom-0\.5 h-px bg-gold\/70"><\/span>/,'');
   return route.fulfill({response,body});
  }
  return route.continue();
 });
 await page.goto(base);const home=page.getByRole('navigation',{name:'Main',exact:true}).locator('ul a[href="/"]');
 await expect(home.locator('span.absolute')).toHaveCount(1);await page.waitForTimeout(300);assert.deepEqual(errors,[]);
 console.log(`PASS cached-pathname hydration ${width}px ${reducedMotion}`);await context.close();
}}finally{await browser.close();}
