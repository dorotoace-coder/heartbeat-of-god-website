// Temporary local-only fixture; removed in finally. No production content or writes.
import fs from 'node:fs';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
const {chromium,expect}=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const fixture='src/app/counter-local-fixture/page.tsx';if(fs.existsSync(fixture))throw Error('Fixture already exists');
fs.mkdirSync('src/app/counter-local-fixture',{recursive:true});
fs.writeFileSync(fixture,`'use client';import {useState} from 'react';import AnimatedNumber from '@/components/ui/AnimatedNumber';import Countdown from '@/components/programs/Countdown';export default function Fixture(){const [value,setValue]=useState(9);return <main><h1>Fictional counter test</h1><div data-testid="number" style={{fontSize:32}}><AnimatedNumber value={value}/></div><button onClick={()=>setValue(10)}>Ten</button><button onClick={()=>setValue(1000)}>Thousand</button><button onClick={()=>setValue(-2)}>Negative</button><Countdown to="2099-01-01T09:00:00+01:00" label="Example program"/></main>}`);
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack','--port','3229'],{stdio:['ignore',fs.openSync('/tmp/hbg-counter-dev.log','w'),fs.openSync('/tmp/hbg-counter-dev.log','a')],env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'fixture-key'}});
let browser;
try{
 for(let n=0;n<60;n++){try{await fetch('http://localhost:3229/counter-local-fixture');break;}catch{await new Promise(r=>setTimeout(r,500));}}
 browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 for(const width of [390,1280])for(const reducedMotion of ['reduce','no-preference']){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='localhost'?route.continue():route.abort());
  await page.goto('http://localhost:3229/counter-local-fixture');await expect(page.getByRole('timer')).toBeVisible({timeout:15000});const number=page.getByTestId('number');
  await expect(number.locator('.hbg-counter__sr')).toHaveText('9');
  for(const [button,label] of [['Ten','10'],['Thousand','1,000'],['Negative','-2']]){await page.getByRole('button',{name:button,exact:true}).click();await expect(number.locator('.hbg-counter__sr')).toHaveText(label);await page.waitForTimeout(1300);const visible=await number.locator('[data-numeral]').evaluateAll(nodes=>nodes.filter(n=>Math.abs(parseFloat(n.style.transform.replace('translateY(','')))<0.01).map(n=>n.textContent).join(''));assert.equal(visible,label.replace(/[^0-9]/g,''));}
  await expect(page.getByRole('timer')).toBeVisible();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
  if(reducedMotion==='reduce')assert.equal(await number.locator('.hbg-counter__strip').evaluateAll(nodes=>nodes.some(n=>n.style.filter)),false);
  console.log(`PASS rolling values/carry/negative/countdown, ${width}px, ${reducedMotion}`);await page.close();
 }
}finally{if(browser)await browser.close();server.kill('SIGTERM');fs.unlinkSync(fixture);fs.rmdirSync('src/app/counter-local-fixture');fs.rmSync('.next/dev/types',{recursive:true,force:true});}
