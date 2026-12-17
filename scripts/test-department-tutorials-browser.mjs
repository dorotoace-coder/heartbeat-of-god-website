// Run against a local production build with synthetic sign-ins and intercepted requests.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3287";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

const routes = {
  Media:"media", Treasury:"treasury", Attendance:"attendance", Pastorate:"pastorate",
  "Foundation School":"school", "Follow-up":"followup", Evangelism:"evangelism",
};
async function exercise(width, department, mode="worker") {
  const viewOnly=mode==="view only";
  const lead=mode==="lead";
  const routeName=routes[department];
  // An assigned pastor can have another primary workspace.
  let workspace=lead ? "pastor" : routeName==="pastorate" ? "media" : routeName;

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
  await page.route("**/*",route=>{
    const request=route.request(), url=new URL(request.url());
    if(url.origin===base) return route.continue();
    if(url.hostname!=="placeholder.supabase.co") return route.abort();
    const reply=json=>route.fulfill({json});
    const endpoint=url.pathname.split("/").at(-1);
    if(checking && request.method()!=="GET") writes.push(endpoint);
    switch(endpoint){
      case "user": return reply(user);
      case "staff_workspace": return reply(workspace);
      case "staff_workspaces": return reply(mode==="both"?["evangelism","followup"]:[workspace]);
      case "choose_staff_workspace": workspace=request.postDataJSON().p_workspace; return reply(workspace);
      case "profiles": return reply({full_name:"Fixture",role:lead?"owner":"staff"});
      case "pastorate_is_lead": return reply(lead);
      case "pastorate_assignments": return reply(routeName==="pastorate"?[{user_id:user.id,active:true}]:[]);
      case "foundation_classes": return reply(mode==="empty"?[]:[{id:"class",title:"Sample",starts_on:"2026-01-04"}]);
      case "foundation_roster": return reply([{person_id:"learner",full_name:"Sample learner"}]);
      case "newcomer_access": return reply({lead});
      case "can_use_media_vault": return reply(workspace==="media");
      case "can_add_pulse_service": return reply(!viewOnly);
      case "service_attendance_access": return reply([{can_submit:!viewOnly,can_correct:false}]);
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
  await page.locator('[data-h-tutorial="'+department+'"]').waitFor();
  if(["treasury","attendance"].includes(workspace) && !viewOnly) await page.locator('[data-h-task="service"]').first().waitFor();
  await page.waitForLoadState("networkidle");
  checking=true;
  await press("Ask Wordie");
  assert.equal(await page.getByRole("button",{name:/Start .* tutorial/}).count(),1);
  await press("Start "+department+" tutorial");
  const marker=page.locator("[data-h-current]");
  const tour=page.getByRole("region",{name:"Walkthrough with Wordie"});
  await tour.waitFor();
  assert.ok(await tour.locator(".wordie-guide").isVisible());
  if(!viewOnly){
    await press("Next");
    const step=await marker.getAttribute("data-h-step");
    await press("Back");
    await press("Next");
    await press("Exit");
    await press("Ask Wordie");
    await press("Resume "+department+" tutorial");
    assert.equal(await marker.getAttribute("data-h-step"),step);
    await press("Back");
  }
  const notes=[];
  for(let i=0;i<20;i++){
    assert.equal(await marker.evaluate(el=>el.closest("[data-h-tutorial]")?.dataset.hTutorial),department);
    notes.push(await marker.getAttribute("data-h-step"));
    const box=await tour.boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width);
    if(await button("Quick check").count()) break;
    await press("Next");
  }
  const instructions=notes.join(" ");
  if(viewOnly) assert.doesNotMatch(instructions,/Save headcount|add a missing|before saving/i);
  else if(mode==="empty") assert.match(instructions,/assign you a class/);
  else assert.match(instructions, {
    Media:/Drive folder/, Attendance:/first timers/, Treasury:/bank reference/, Pastorate:/backup/,
    "Foundation School":/Present or Absent/, "Follow-up":/Assigned to me/, Evangelism:/permission/,
  }[department]);
  if(routeName==="school") assert.equal(instructions.includes("class name, first Sunday"),lead);
  if(routeName==="pastorate") assert.equal(instructions.includes("Describe the area"),lead);
  if(routeName==="followup") assert.doesNotMatch(instructions,/visit date, location/);
  if(routeName==="evangelism") assert.doesNotMatch(instructions,/Assigned to me/);
  await press("Quick check");
  const choices=tour.getByRole("button");
  const correct=["attendance","pastorate","followup"].includes(routeName)?0:1;
  await choices.nth(1-correct).click();
  await tour.getByText(/Try again/).waitFor();
  await choices.nth(correct).click();
  await tour.getByText(/Well done/).waitFor();
  await press("Finish");
  await press("Ask Wordie");
  await press("Start "+department+" tutorial");
  await page.keyboard.press("Escape");
  await tour.waitFor({state:"hidden"});
  assert.deepEqual(writes,[]);
  checking=false;
  if(mode==="both"){
    await page.getByLabel("My department").selectOption("followup");
    await page.locator('[data-h-tutorial="Follow-up"]').waitFor();
    assert.equal(await page.locator("[data-h-tutorial]").count(),1);
  }
  const permitted = new Set([workspace,routeName]);

  for(const other of Object.values(routes).filter(key=>!lead && !permitted.has(key))){
    await page.goto(base+"/admin?view="+other);
    await page.getByText(other==="pastorate"?/needs an active pastoral role/:/belongs to another department/).waitFor();
    await press("Ask Wordie");
    assert.equal(await page.locator("[data-h-tutorial]").count(),0);
    assert.equal(await page.getByRole("button",{name:/tutorial/i}).count(),0);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("PASS",department,width,mode,notes.length);
}
try {
  for(const width of [360,1280]){
    for(const department of Object.keys(routes)) await exercise(width,department);
    await exercise(width,"Evangelism","both");
    await exercise(width,"Attendance","view only");
    await exercise(width,"Foundation School","empty");
    for(const department of ["Foundation School","Pastorate"]) await exercise(width,department,"lead");
  }
} finally {await browser.close();}
