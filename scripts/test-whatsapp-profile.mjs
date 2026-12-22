import { createRequire } from "node:module";
const loadModule = createRequire(import.meta.url);
// Local component test with jsdom, a disposable database and no network.
const assert = loadModule("node:assert/strict");
const fs = loadModule("node:fs");
const ts = loadModule("typescript");
const { JSDOM } = loadModule("jsdom");
const { PGlite } = loadModule("@electric-sql/pglite");
const dom = new JSDOM("<main></main>", { url: "http://localhost/" });
global.window = dom.window;
global.document = window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const { act, createElement } = loadModule("react");
const { createRoot } = loadModule("react-dom/client");

async function test() {
  const db = new PGlite();
  const root = createRoot(document.querySelector("main"));
  try {
    await db.exec("create role authenticated;create role anon;");
    for (const path of ["tests/preparation/bootstrap.sql","supabase/migrations/20261206125048_service_preparation.sql",
      "tests/whatsapp/setup.sql","supabase/migrations-pending/whatsapp_drafts.sql"]) await db.exec(fs.readFileSync(path,"utf8"));
    const account = (await db.query("select id,phone,phone_confirmed_at::text from auth.users where phone is not null")).rows[0];
    await db.exec("set role authenticated;select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false)");
    let pending, writes = 0;
    const supabase = { rpc(name, args) {
      if (name === "wa_preferences") {
        pending = db.query("select * from public.wa_preferences()").then(r => ({data:r.rows}));
      } else {
        assert.equal(name,"wa_preference");
        writes++;
        pending = db.query("select public.wa_preference($1,$2,$3,$4,$5) as revision",
          [args.p_purpose,args.p_grant,args.p_revision,args.p_actor,args.p_verified_at])
          .then(r => ({data:r.rows[0].revision})).catch(error => ({error}));
      }
      return pending;
    }};
    const code = ts.transpileModule(fs.readFileSync("src/components/admin/WhatsAppPreferences.tsx","utf8"),
      {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const component = {};
    new Function("exports","require",code)(component, name => name === "@/lib/supabase" ? {supabase} :
      name === "./PulseHint" ? {default:()=>null} : loadModule(name));
    async function render(user,key) {
      await act(async()=>root.render(createElement(component.default,{account:user,key})));
      await act(async()=>{await pending;});
    }
    const controls = () => [...document.querySelectorAll("[data-h-task=whatsapp]")];
    async function toggle(i) { await act(async()=>{controls()[i].click();await pending;}); }
    await render({id:account.id},1);
    assert.equal(controls().length,2);
    assert(controls().every(b=>b.disabled));
    await render(account,2);
    assert.equal(writes,0);
    assert(!document.body.textContent.includes(account.phone));
    await toggle(0);
    assert.deepEqual(controls().map(b=>b.textContent),["Turn off","Turn on"]);
    await render(account,3);
    assert.equal(controls()[0].textContent,"Turn off");
    await toggle(0);
    assert.equal(controls()[0].textContent,"Turn on");
    await render({...account,id:crypto.randomUUID()},4);
    await toggle(1);
    assert.match(document.body.textContent,/couldn’t confirm/);
    assert.equal(controls().length,0);
    assert.equal(writes,3);
    console.log("Profile to SQL test passed");
  } finally {
    await act(async()=>root.unmount());
    await db.close();
    dom.window.close();
  }
}
test().catch(error=>{console.error(error.message,error.stack?.slice(0,400));process.exitCode=1;});
