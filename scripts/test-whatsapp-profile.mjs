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
global.FormData = window.FormData;
global.IS_REACT_ACT_ENVIRONMENT = true;
const { act, createElement } = loadModule("react");
const { createRoot } = loadModule("react-dom/client");

async function test() {
  const db = new PGlite();
  const root = createRoot(document.querySelector("main"));
  try {
    await db.exec("create role authenticated;create role anon; create role service_role;");
    for (const path of ["tests/preparation/bootstrap.sql","supabase/migrations/20261206125048_service_preparation.sql",
      "tests/whatsapp/setup.sql","supabase/migrations-pending/whatsapp_drafts.sql"]) await db.exec(fs.readFileSync(path,"utf8"));
    const { id } = (await db.query("select md5('worker')::uuid as id")).rows[0];
    const account = { id };
    const phone = "+" + "1".repeat(11);
    const goodCode = "234" + "567";
    const providerSid = "VE" + "a".repeat(32);
    const actorToken = "fictional";
    const env = {
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "fictional",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
      HBG_PHONE_PILOT_ENABLED: "true",
      HBG_PHONE_PILOT_SUPABASE_URL: "http://127.0.0.1",
      HBG_PHONE_PILOT_ACCOUNT: id,
      HBG_PHONE_PILOT_NUMBER: phone,
      HBG_TWILIO_VERIFY_SERVICE_SID: "VA" + "a".repeat(32),
      HBG_TWILIO_ACCOUNT_SID: "fictional",
      HBG_TWILIO_AUTH_TOKEN: "fictional",
    };
    await db.exec("set role authenticated;select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false)");
    let pending, writes = 0;
    let authAccount = account;
    let requests = 0;
    let confirmations = 0;
    const rpcQueries = {
      wa_start_phone: ["select public.wa_start_phone($1,$2)::text as value", "p_person", "p_phone"],
      wa_pilot_allows: ["select public.wa_pilot_allows($1,$2) as value", "p_person", "p_phone"],
      wa_reserve_pilot_sms: ["select public.wa_reserve_pilot_sms($1,$2)::text as value", "p_person", "p_phone"],
      wa_bind_phone: ["select public.wa_bind_phone($1,$2,$3) as value", "p_person", "p_started", "p_sid"],
      wa_check_phone: ["select phone,started_at::text,provider_sid from public.wa_check_phone($1)", "p_person"],
      wa_finish_phone: ["select public.wa_finish_phone($1,$2,$3) as value", "p_person", "p_started", "p_sid"],
    };
    function createClient(url, key) {
      assert.equal(url, env.NEXT_PUBLIC_SUPABASE_URL);
      if (key === env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
        return { auth: { async getUser(token) {
          return { data: { user: token === actorToken ? authAccount : null } };
        } } };
      }
      assert.equal(key, env.SUPABASE_SERVICE_ROLE_KEY);
      return { rpc(name, args) {
        const [sql, ...keys] = rpcQueries[name];
        async function execute() {
          await db.exec("reset role;set role service_role");
          try {
            const result = await db.query(sql, keys.map(key => args[key]));
            const row = result.rows[0];
            return { data: name === "wa_check_phone" ? row ?? null : row?.value ?? null };
          } catch (error) {
            return { error };
          } finally {
            await db.exec("reset role;set role authenticated");
          }
        }
        return name === "wa_check_phone" ? { maybeSingle: execute } : execute();
      } };
    }
    const supabase = { auth: {
      async getSession() { return { data: { session: { user: authAccount, access_token: actorToken } } }; },
    }, rpc(name, args) {
      if (name === "wa_preferences") {
        pending = db.query("select * from public.wa_preferences()").then(r => ({data:r.rows}));
      } else if (name === "wa_production_pilot") {
        return { maybeSingle() {
          pending = db.query("select * from public.wa_production_pilot()")
            .then(r => ({ data: r.rows[0] ?? null }));
          return pending;
        } };
      } else if (name === "wa_verified_phone") {
        return { maybeSingle() {
          pending = db.query("select last_four,verified_at::text from public.wa_verified_phone()")
            .then(r => ({ data: r.rows[0] ?? null }));
          return pending;
        } };
      } else {
        assert.equal(name,"wa_preference");
        writes++;
        pending = db.query("select public.wa_preference($1,$2,$3,$4,$5) as revision",
          [args.p_purpose,args.p_grant,args.p_revision,args.p_actor,args.p_verified_at])
          .then(r => ({data:r.rows[0].revision})).catch(error => ({error}));
      }
      return pending;
    }};
    const compile = path => ts.transpileModule(fs.readFileSync(path,"utf8"),
      {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    async function simulatedProvider(url, options) {
      assert.equal(new URL(url).origin, "https://verify.twilio.com");
      const payload = options.body;
      if (url.endsWith("/Verifications")) {
        requests++;
        assert.equal(payload.get("To"), phone);
        assert.equal(payload.get("Channel"), "sms");
        return Response.json({ sid: providerSid, status: "pending", to: phone });
      }
      assert(url.endsWith("/VerificationCheck"));
      assert.equal(payload.get("VerificationSid"), providerSid);
      confirmations++;
      return Response.json({ sid: providerSid, to: phone,
        status: payload.get("Code") === goodCode ? "approved" : "pending" });
    }
    const api = {};
    new Function("exports","require","process","fetch",compile("src/app/api/pulse/phone-verification/route.ts"))(
      api, name => name === "next/server" ? { NextResponse: Response } : { createClient },
      { env }, simulatedProvider);
    const request = (body, token = actorToken) => api.POST(new Request("http://localhost/api/pulse/phone-verification", {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }));
    env.VERCEL_ENV = "production";
    assert.equal((await request({ action: "start", phone })).status, 503);
    delete env.VERCEL_ENV;
    assert.equal((await request({ action: "start", phone }, "wrong")).status, 403);
    assert.equal((await request({ action: "start", phone: "+" + "2".repeat(11) })).status, 400);
    assert.equal(requests, 0);
    const code = compile("src/components/admin/WhatsAppPreferences.tsx");
    const component = {};
    new Function("exports","require","fetch",code)(component, name => name === "@/lib/supabase" ? {supabase} :
      name === "./PulseHint" ? {default:()=>null} : loadModule(name),
      (url, options) => {
        pending = api.POST(new Request("http://localhost" + url, options));
        return pending;
      });
    async function render(user,key,productionPilot=false) {
      await act(async()=>root.render(createElement(component.default,{account:user,key,productionPilot})));
      await act(async()=>{await pending;});
    }
    const controls = () => [...document.querySelectorAll("[data-h-task=whatsapp]")];
    async function toggle(i) { await act(async()=>{controls()[i].click();await pending;}); }
    await render({id:account.id},1);
    assert.equal(controls().length,2);
    assert(controls().every(b=>b.disabled));
    async function submit(name, value) {
      const field = document.querySelector(`form [name="${name}"]`);
      assert(field);
      field.value = value;
      await act(async () => {
        field.form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
        await Promise.resolve();
        await pending;
      });
      await act(async () => { await pending; });
    }
    await submit("phone", "555");
    assert.equal(requests, 0);
    assert.match(document.body.textContent, /country code/);
    authAccount = { id: crypto.randomUUID() };
    await submit("phone", phone);
    assert.equal(requests, 0);
    assert.match(document.body.textContent, /sign-in changed/);
    authAccount = { id: account.id };
    await submit("phone", phone);
    assert.equal(requests, 1);
    assert.equal((await request({ action: "start", phone })).status, 429);
    assert(controls().every(b => b.disabled));
    await submit("code", "000" + "000");
    assert.equal(confirmations, 1);
    assert.match(document.body.textContent, /couldn’t confirm the code/);
    assert(controls().every(b => b.disabled));
    await submit("code", goodCode);
    assert.equal(confirmations, 2);
    assert.match(document.body.textContent, /Number verified/);
    assert(controls().every(b => !b.disabled));
    assert.deepEqual(controls().map(b => b.textContent), ["Turn on", "Turn on"]);
    assert.equal(writes,0);
    assert(!document.body.textContent.includes(phone));
    assert.equal((await request({ action: "check", code: goodCode })).status, 400);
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
    await db.exec("reset role; delete from wa_private.verified_phones; delete from wa_private.decisions;");
    await db.exec(fs.readFileSync("supabase/migrations-pending/whatsapp_production_pilot.sql","utf8"));
    env.VERCEL_ENV = "production";
    assert.equal((await request({ action:"start", phone })).status,503);
    env.HBG_WA_PRODUCTION_PILOT = "true";
    await db.exec("set role authenticated");
    await render(account,5,true);
    assert.equal(document.querySelector('[aria-labelledby="wa-title"]'),null);
    assert.equal((await request({ action:"start", phone })).status,403);
    await assert.rejects(db.query("select public.wa_preference('guest',false,0,auth.uid(),null)"),/Pilot account required/);
    await db.exec("reset role");
    await db.query("insert into wa_private.production_pilot(person,phone,enabled) values($1,$2,true)",[id,phone]);
    await db.exec("set role authenticated");
    await render(account,6,true);
    assert.match(document.body.textContent,/Waiting for approval/);
    assert.equal((await request({ action:"start", phone })).status,429);
    authAccount={id:crypto.randomUUID()};
    assert.equal((await request({ action:"start", phone })).status,403);
    authAccount=account;
    assert.equal(requests,1);
    await db.exec("reset role; update wa_private.production_pilot set sms_approved_until=now()+interval '10 minutes'; set role authenticated");
    await render(account,7,true);
    await submit("phone",phone);
    assert.equal(requests,2);
    assert.equal((await request({ action:"start", phone })).status,429);
    assert.equal(requests,2);
    await render(account,8,true);
    assert(document.querySelector("input[name=code]"));
    await submit("code",goodCode);
    assert.deepEqual(controls().map(b=>b.textContent),["Turn on","Turn on"]);
    await toggle(0);
    assert.deepEqual(controls().map(b=>b.textContent),["Turn off","Turn on"]);
    await toggle(0);
    assert.deepEqual(controls().map(b=>b.textContent),["Turn on","Turn on"]);
    assert.equal((await request({ action:"start", phone })).status,429);
    assert.equal(requests,2);
    console.log("Staging and production pilot passed with a simulated SMS provider. A single permit allows one request.");
  } finally {
    await act(async()=>root.unmount());
    await db.close();
    dom.window.close();
  }
}
test().catch(error=>{console.error(error.message,error.stack?.slice(0,400));process.exitCode=1;});
