// Run against a local production build with synthetic sign-ins and intercepted requests.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3287";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

import {setup,assignments} from "../tests/workspace-practice/fixture.mjs";

async function exercise(width, department, fixture) {
  const lead=department==="lead";
  const routeName=assignments[department]?.[0] ?? "worker-progress";
  const workspace=lead || department==="admin" ? "pastor" : routeName==="followup" ? "evangelism" : routeName;
  await fixture.login(department);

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
  let checking=false;
  page.on("pageerror", error=>errors.push(error.message));
  await page.route("**/*",async route=>{
    const request=route.request(), url=new URL(request.url());
    if(url.origin===base) return route.continue();
    if(url.hostname!=="placeholder.supabase.co") return route.abort();
    const reply=json=>route.fulfill({json});
    const endpoint=url.pathname.split("/").at(-1);
    if(endpoint==="workspace_practice"){
      const {p_department,p_action,p_choices,p_attempt}=request.postDataJSON();
      assert.equal(p_department,department);
      return reply(await fixture.worker(department,p_action,p_choices?.join(" "),p_attempt));
    }
    if(endpoint==="workspace_practice_report"){
      assert.ok(lead);
      return reply(await fixture.report());
    }
    if(checking && request.method()!=="GET") writes.push(endpoint);
    switch(endpoint){
      case "user": return reply(user);
      case "staff_workspace": return reply(workspace);
      case "staff_workspaces": return reply([workspace]);
      case "profiles": return reply({full_name:"Fixture",role:lead?"owner":"staff"});
      case "pastorate_is_lead": return reply(lead);
      case "pastorate_assignments": return reply(routeName==="pastorate"?[{user_id:user.id,active:true}]:[]);
      case "foundation_classes": return reply([{id:"class",title:"Sample",starts_on:"2026-01-04"}]);
      case "foundation_roster": return reply([{person_id:"learner",full_name:"Sample learner"}]);
      case "newcomer_access": return reply({lead});
      case "can_use_media_vault": return reply(workspace==="media");
      case "can_add_pulse_service": return reply(true);
      case "service_attendance_access": return reply([{can_submit:true,can_correct:false}]);
      case "treasury_portal_access": return reply([{church_id:"fixture"}]);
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
  await page.goto(base+"/admin?view="+routeName);
  if(lead){
    await page.getByText("7 of 8 workspace assignments completed").waitFor();
    await page.getByLabel("Show unfinished only").check();
    await page.getByText("Example second").waitFor();
    assert.equal(await page.getByText("Completed",{exact:true}).count(),0);
    await page.getByLabel("Show unfinished only").uncheck();
    await page.getByRole("combobox",{name:"Department",exact:true}).selectOption("Media");
    await page.getByText("1 of 2 workspace assignments completed").waitFor();
    await press("Refresh progress");
    await page.getByText("Latest score 2/2 · 2 attempts").waitFor();
  } else if(department==="admin"){
    await page.getByText(/Only the Lead Pastor can review/).waitFor();
    assert.equal(await page.getByText("Example second").count(),0);
  } else {
    const [,practice,answers]=assignments[department];
    const dialog=page.getByRole("dialog",{name:department+" practice"});
    async function open(){
      await page.locator('[data-h-tutorial="'+department+'"]').waitFor();
      await page.waitForLoadState("networkidle");
      checking=true;
      await press("Ask Wordie");
      await press("Practise safely");
      await dialog.waitFor();
      const box=await dialog.boundingBox();
      assert.ok(box.x>=0 && box.x+box.width<=width);
    }
    async function choose(values,action){
      for(const [i,value] of values.split(" ").entries())
        await dialog.locator('input[name="q'+i+'"][value="'+value+'"]').check();
      await press(action);
    }
    await open();
    await press("Start practice");
    await choose("a a","Check practice");
    await dialog.getByText(/Try again/).waitFor();
    await choose(practice,"Check practice");
    await dialog.getByText(/2 of 2 · Assessment/).waitFor();
    await choose("a a","Check my answers");
    await dialog.getByText(/You scored/).waitFor();
    checking=false;
    await page.reload();
    await open();
    await dialog.getByText(/You scored/).waitFor();
    await choose(answers,"Check my answers");
    await dialog.getByText(/Well done/).waitFor();
    await press("Close practice");
    await press("Practise safely");
    await dialog.getByText(/Well done/).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    assert.deepEqual(writes,[]);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("PASS",department,width);
}
try {
  for(const width of [360,1280]){
    const fixture=await setup();
    try {
      for(const department of [...Object.keys(assignments),"admin","lead"]) await exercise(width,department,fixture);
    } finally {await fixture.db.close();}
  }
} finally {await browser.close();}
