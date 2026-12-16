// Run against a local production build with synthetic sign-ins and intercepted requests.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3287";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

async function exercise(width, department, viewOnly=false) {
  const workspace=department.toLowerCase();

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
      case "staff_workspaces": return reply([workspace]);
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
  await page.goto(base+"/admin?view="+workspace);
  await page.locator('[data-h-tutorial="'+department+'"]').waitFor();
  if(workspace!=="media" && !viewOnly) await page.locator('[data-h-task="service"]').first().waitFor();
  await page.waitForLoadState("networkidle");
  checking=true;
  await press("Ask H");
  assert.equal(await page.getByRole("button",{name:/Start .* tutorial/}).count(),1);
  await press("Start "+department+" tutorial");
  const marker=page.locator("[data-h-current]");
  const tour=page.getByRole("region",{name:"Walkthrough with H"});
  await tour.waitFor();
  if(!viewOnly){
    await press("Next");
    const step=await marker.getAttribute("data-h-step");
    await press("Back");
    await press("Next");
    await press("Exit");
    await press("Ask H");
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
  else assert.match(instructions, {Media:/Drive folder/,Attendance:/first timers/,Treasury:/bank reference/}[department]);
  await press("Quick check");
  const choices=tour.getByRole("button");
  const correct=workspace==="attendance"?0:1;
  await choices.nth(1-correct).click();
  await tour.getByText(/Try again/).waitFor();
  await choices.nth(correct).click();
  await tour.getByText(/Well done/).waitFor();
  await press("Finish");
  await press("Ask H");
  await press("Start "+department+" tutorial");
  await page.keyboard.press("Escape");
  await tour.waitFor({state:"hidden"});
  assert.deepEqual(writes,[]);
  checking=false;
  for(const other of ["media","attendance","treasury"].filter(key=>key!==workspace)){
    await page.goto(base+"/admin?view="+other);
    await page.getByText(/belongs to another department/).waitFor();
    await press("Ask H");
    assert.equal(await page.locator("[data-h-tutorial]").count(),0);
    assert.equal(await page.getByRole("button",{name:/tutorial/i}).count(),0);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("PASS",department,width,viewOnly?"view only":"worker",notes.length);
}
try {
  for(const width of [360,1280]){
    for(const department of ["Media","Treasury","Attendance"]) await exercise(width,department);
    await exercise(width,"Attendance",true);
  }
} finally {await browser.close();}
