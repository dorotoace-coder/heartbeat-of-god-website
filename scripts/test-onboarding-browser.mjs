// Run against a local production build with synthetic sign-ins and intercepted requests.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3287";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

import {guidanceFixture} from "../tests/workspace-practice/guidance.mjs";
const content={id:'foundation',title:'Foundation School',summary:'Fictional training fixture',lessons:[{id:'l1',title:'Student lesson',objective:'Learn',paragraphs:['Student teaching'],scripture:[{reference:'Example 1:1',version:'KJV',text:'Saved KJV passage fixture'}],reflection:'Apply this lesson'}],role:{duties:['Attend the lesson'],boundaries:['Ask for guidance'],reportsTo:'Teacher'},standards:['Prepare'],scripts:Array.from({length:5},(_,i)=>({situation:'Teacher conversation '+i,words:'Teacher guide words'})),drills:[{situation:'Class practice',wrong:'Wrong',right:'Right'}],checklist:{before:['Prepare register'],after:['Record attendance']},quiz:Array.from({length:3},(_,i)=>({id:'q'+i,question:'Question '+i,options:['One','Two'],correctIndex:1,explanation:'Explanation'})),testimony:{kind:'placeholder',text:'Fictional placeholder'}};
async function exercise(width,fixture) {
  const workspace="school";
  await fixture.db.exec("insert into training_modules values ('foundation',1,'published')");
  await fixture.login("Foundation School");
  const context = await browser.newContext({viewport:{width,height:840},hasTouch:width===360,reducedMotion:width===360?"reduce":"no-preference"});
  const user = {id:workspace,role:"authenticated"};
  const expires = Math.floor(Date.now()/1000)+3600;
  const token = [{alg:"HS256"},{sub:workspace,exp:expires}].map(v=>Buffer.from(JSON.stringify(v)).toString("base64url")).join(".")+".fixture";
  await context.addInitScript(({base,user,token,expires})=>{
    if(location.origin===base) localStorage.setItem("sb-placeholder-auth-token",JSON.stringify({
      user, access_token:token, refresh_token:"fixture", token_type:"bearer", expires_at:expires,
    }));
  },{base,user,token,expires});
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [], writes = [];

  page.on("pageerror", error=>errors.push(error.message));
  await page.route("**/*",async route=>{
    const request=route.request(), url=new URL(request.url());
    if(url.origin===base) return route.continue();
    if(url.hostname!=="placeholder.supabase.co") return route.abort();
    const reply=json=>route.fulfill({json});
    const endpoint=url.pathname.split("/").at(-1);
    if(endpoint==="worker_guidance"){
      const {p_action,p_department,p_kind,p_revision}=request.postDataJSON();
      if(p_action!=="next") writes.push(p_action);
      return reply(await fixture.guide(p_action,p_department,p_kind,p_revision));
    }
    switch(endpoint){
      case "user": return reply(user);
      case "staff_workspace": return reply(workspace);
      case "staff_workspaces": return reply([workspace]);
      case "training_access": return reply({allowed:true,pastor:false});
      case "training_modules": return reply([{id:"foundation",revision:1,status:"published",content,updated_at:"2026-01-01T00:00:00Z"}]);
      case "profiles": return reply({full_name:"Example",role:"staff"});
      case "foundation_classes": return reply([{id:"class",title:"Sample",starts_on:"2026-01-04"}]);
      case "foundation_roster": return reply([{person_id:"learner",full_name:"Sample learner"}]);
      case "learning_journey_state": return reply({welcomed_at:"2026-01-01",courses:[]});
      default: return reply([]);
    }
  });
  const button=name=>page.getByRole("button",{name,exact:true});
  async function press(name){
    const el=button(name);
    if(width===360) await el.tap();
    else { await el.focus(); await page.keyboard.press("Enter"); }
  }
  const home=()=>page.goto(base+"/admin");
  const tour=page.getByRole("link",{name:"Start my tour"});
  const panel=page.getByLabel("Walkthrough with Wordie");
  await home();
  await tour.waitFor();
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  const hint=page.getByRole("button",{name:"Help with Training reminders"});
  const explanation=page.getByText(/Wordie shows one suggestion/);
  if(width===360) await hint.tap();
  else await hint.hover();
  await explanation.waitFor();
  await page.keyboard.press("Escape");
  await explanation.waitFor({state:"hidden"});
  await tour.click();
  await panel.waitFor();
  await press("Exit");
  await home();
  await tour.waitFor();
  assert.deepEqual(writes,[]);
  await tour.click();
  await panel.waitFor();
  for(let i=0;i<15 && await panel.getByText("Next",{exact:true}).count();i++) await press("Next");
  await press("Quick check");
  await press("Finish tour");
  await page.getByRole("link",{name:"Review training"}).waitFor();
  await press("Remind me tomorrow");
  await page.getByText(/after 24 hours/).waitFor();
  assert.equal(await fixture.guide(),null);
  await fixture.db.exec("reset role;update workspace_private.guidance_receipts set remind_after=now()-interval '1 hour' where kind='course'");
  await fixture.login("Foundation School");
  await home();
  await page.getByRole("link",{name:"Review training"}).click();
  await page.getByText("Student teaching",{exact:true}).waitFor();
  await press("Mark reviewed");
  await page.waitForURL(base+"/admin");
  assert.equal(await fixture.guide(),null);
  assert.deepEqual(writes,["reviewed","later","reviewed"]);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("PASS",width);
}
try {
  for(const width of [360,1280]){
    const fixture=await guidanceFixture();
    try {await exercise(width,fixture);} finally {await fixture.db.close();}
  }
} finally {await browser.close();}
