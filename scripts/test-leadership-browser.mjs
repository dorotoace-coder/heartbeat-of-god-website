// Run against a local production build with synthetic sign-ins and intercepted requests.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3287";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

async function exercise(width, role) {
  const lead = role === "lead" || role === "empty";
  const workspace = role === "worker" ? "media" : "pastor";
  const context = await browser.newContext({viewport:{width,height:840},hasTouch:width===360,reducedMotion:"reduce"});
  const user = {id:role,role:"authenticated"};
  const expires = Math.floor(Date.now()/1000)+3600;
  const token = [{alg:"HS256"},{sub:role,exp:expires}].map(v=>Buffer.from(JSON.stringify(v)).toString("base64url")).join(".")+".fixture";
  await context.addInitScript(({base,user,token,expires})=>{
    if(location.origin===base) localStorage.setItem("sb-placeholder-auth-token",JSON.stringify({
      user, access_token:token, refresh_token:"fixture", token_type:"bearer", expires_at:expires,
    }));
  },{base,user,token,expires});
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [], writes = [];
  let reads = 0, stale = false;
  const state = {
    revision:"start", welfare:null, classes:[], routes:[],
    departments:[{id:"team",name:"Fixture team",head:null}],
    people:["teacher","worker","leader","pastor","follow"].map(id=>({
      id, name:"Fixture "+id, named:true, available:role!=="empty" && (id==="teacher" || id==="follow"), pastor:id==="pastor",
    })),
  };
  page.on("pageerror", err=>errors.push(err.message));
  await page.route("**/*",route=>{
    const req = route.request(), url = new URL(req.url());
    if(url.origin===base) return route.continue();
    if(url.hostname!=="placeholder.supabase.co") return route.abort();
    const reply = json=>route.fulfill({json});
    if(url.pathname==="/auth/v1/user") return reply(user);
    switch(url.pathname.split("/").at(-1)){
      case "staff_workspace":return reply(workspace);
      case "staff_workspaces":return reply([workspace]);
      case "profiles":return reply({full_name:"Fixture",role:"owner"});
      case "pastorate_is_lead":return reply(lead);
      case "learning_journey_state":return reply({welcomed_at:"2026-01-01",courses:[]});
      case "leadership_state": reads++;return reply(state);
      case "leadership_save":{
        const args=req.postDataJSON();
        if(stale)return route.fulfill({status:409,json:{code:"40001",message:"stale"}});
        assert.equal(args.p_revision,state.revision);
        writes.push(args.p_action);
        const person=state.people.find(p=>p.id===args.p_person);
        switch(args.p_action){
          case "teams":person.teams=args.p_title;break;
          case "teacher":person.teacher=true;person.available=false;break;
          case "outreach":person.outreach=true;person.available=false;break;
          case "class":state.classes=[{id:"class",title:args.p_title,date:args.p_date,teacher:person.id}];break;
          case "department":
            assert.deepEqual(args.p_workers,["worker"]);
            state.departments[0].head=person.id;
            state.routes=[{worker:"worker",leader:person.id,department:"team"}];break;
          case "lead":person.lead=true;break;
          case "welfare":state.welfare=person.id;break;
          default:throw new Error("Unexpected change");
        }
        state.revision=String(writes.length);
        return reply(state);
      }
      default:return reply([]);
    }
  });
  await page.goto(base+"/admin?view=leadership");
  const text = s=>page.getByText(s,{exact:true});
  const label = s=>["Class name","Training completed","First Sunday","Find a worker"].includes(s)
    ? page.getByLabel(s,{exact:true}) : page.getByRole("combobox",{name:s,exact:true});
  const click = s=>page.getByRole("button",{name:s,exact:true}).click();
  const fits = async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  async function askTeacher(){
    await click("Ask Wordie");
    await page.getByLabel("Your question for Wordie").fill("I can't find my teacher");
    await click("Ask");
  }
  if(!lead){
    await page.getByText(role==="worker"?/belongs to another department/:/Only the Lead Pastor/).waitFor();
    assert.equal(await page.getByRole("button",{name:"Help with Leadership and assignments"}).count(),0);
    await askTeacher();
    assert.equal(await text("Show me where").count(),0);
    assert.equal(await text("Show me around this page").count(),0);
    assert.equal(reads,0);
    assert.deepEqual(writes,[]);
  }else if(role==="empty"){
    await text("Record a trained teacher").click();
    await click("Guide me");
    await page.getByText(/Check Assigned teacher first/).waitFor();
    await click("Close");
    await fits();
    assert.deepEqual(writes,[]);
  }else{
    await text("Record a trained teacher").waitFor();
    const marker = page.locator("[data-h-current]");
    await click("Show me");
    await text("Wordie · Step 1 of 3").waitFor();
    await click("Next");
    assert.equal(await marker.evaluate(el=>el.tagName),"SELECT");
    await click("Back");
    await click("Exit");
    assert.equal(await marker.count(),0);
    await click("Ask Wordie");
    await click("Show me around this page");
    await click("Next");
    await click("Next");
    assert.equal(await marker.evaluate(el=>el.tagName),"SUMMARY");
    await text("Record a trained teacher").click();
    await text("Wordie · Step 3 of 7").waitFor();
    for(let i=0;i<4;i++) await click("Next");
    await click("Finish");
    await askTeacher();
    await page.getByText(/Check Assigned teacher first/).waitFor();
    await click("Show me where");
    await page.locator('[data-h-current][data-h-task="teacher"]').waitFor();
    await click("Exit");
    assert.equal(await marker.count(),0);
    assert.deepEqual(writes,[]);
    await text("Record a trained teacher").click();
    await page.locator("summary").filter({hasText:/Menu ·/}).click();
    await page.getByRole("link",{name:"Leadership & Assignments"}).waitFor();
    await page.locator("summary").filter({hasText:/Menu ·/}).click();
    await text("Record a trained teacher").click();
    const hint = page.getByRole("button",{name:"Help with Missing name"});
    const explanation = page.getByRole("dialog",{name:"Missing name"});
    if(width===360) await hint.tap();
    else await hint.hover();
    await explanation.waitFor();
    assert.match(await explanation.innerText(), /confirmed login/);
    const bounds = await explanation.boundingBox();
    assert.ok(bounds.x>=0 && bounds.x+ bounds.width<=width);
    await page.keyboard.press("Escape");
    await explanation.waitFor({state:"hidden"});
    await hint.focus();
    await page.keyboard.press("Enter");
    await explanation.waitFor();
    await page.keyboard.press("Escape");
    await explanation.waitFor({state:"hidden"});
    assert.deepEqual(writes,[]);
    await label("Trained teacher").selectOption("teacher");
    await label("Training completed").fill("2025-01-01");
    page.once("dialog",d=>d.dismiss());
    await click("Save teacher");
    assert.equal(writes.length,0);
    page.on("dialog",d=>d.accept());
    await click("Save teacher");
    await label("Class name").fill("Fixture class");
    await label("First Sunday").fill("2027-01-10");
    await label("Assigned teacher").selectOption("teacher");
    await click("Save class and teacher");
    await text("Class assigned to Fixture teacher.").waitFor();
    await fits();
    await label("Manage").selectOption("department");
    await label("Department").selectOption("team");
    await label("Department leader").selectOption("leader");
    await label("Find a worker").fill("worker");
    await page.getByRole("checkbox",{name:"Fixture worker"}).check();
    await fits();
    await click("Save department leader");
    await page.getByText(/Department leader saved/).waitFor();
    await label("Manage").selectOption("teams");
    await label("Worker").selectOption("worker");
    await label("Workspace access").selectOption("both");
    await click("Save workspace access");
    await page.getByText(/Workspace access saved/).waitFor();
    await fits();
    await label("Manage").selectOption("followup");
    await text("Add a follow-up worker").click();
    await label("New worker").selectOption("follow");
    await click("Add worker");
    await text("Fixture follow is now on the follow-up team.").waitFor();
    await label("Follow-up worker").selectOption("follow");
    await click("Appoint Follow-Up Lead");
    await text("Current leads · Fixture follow").waitFor();
    await fits();
    await label("Manage").selectOption("welfare");
    await label("Active pastor").selectOption("pastor");
    stale=true;
    await click("Assign responsibility");
    await click("Reload assignments");
    stale=false;
    await label("Active pastor").selectOption("pastor");
    await click("Assign responsibility");
    await text("Current Welfare Pastor · Fixture pastor").waitFor();
    await fits();
    assert.deepEqual(writes,["teacher","class","department","teams","outreach","lead","welfare"]);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("PASS",role,width);
}
try{
  for(const width of [360,1280]) for(const role of ["worker","admin","lead","empty"]) await exercise(width,role);
}finally{await browser.close();}
