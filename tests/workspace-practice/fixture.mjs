import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

export const assignments = {
  Media:["media","b c","b a"], Attendance:["attendance","a c","b c"],
  Treasury:["treasury","c b","a b"], Pastorate:["pastorate","b a","c a"],
  "Foundation School":["school","c a","b b"], Evangelism:["evangelism","a b","c b"],
  "Follow-up":["followup","b c","a c"],
};

export async function setup(seedRoster) {
  const {PGlite} = await import(process.env.PGLITE_MODULE);
  const db = new PGlite();
  const migration = suffix => readFileSync(new URL("../../supabase/migrations/"+suffix+".sql",import.meta.url),"utf8");
  const pilot = migration("20261203160252_pilot_access_foundations");
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema preparation_private;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),banned_until timestamptz);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
    create table profiles(id uuid primary key,role text,full_name text);
    create table media_vault_staff(user_id uuid primary key);
    create table service_attendance_access(user_id uuid primary key,can_submit boolean);
    create table treasury_portal_access(user_id uuid primary key,office text);
    create table pastorate_assignments(user_id uuid primary key,active boolean,display_name text);
    create table foundation_teachers(id uuid primary key,full_name text);
    create table outreach_workers(user_id uuid primary key,full_name text);
  `);
  await db.exec(pilot.slice(0,pilot.indexOf("-- Seed only"))+"commit;");
  await db.exec(`
    create table workspace_private.lead_pastors(user_id uuid primary key);
    create function preparation_private.lead() returns boolean language sql stable as $$
      select exists(select from workspace_private.lead_pastors where user_id=auth.uid())
    $$;
  `);
  await db.exec(migration("20261216010000_workspace_practice"));
  const ids = {};
  for(const name of [...Object.keys(assignments),"lead","admin","member","second"]){

    const id=ids[name]=randomUUID();
    await db.query("insert into auth.users(id) values($1)",[id]);
    await db.query("insert into profiles values($1,$2,$3)",[id,["lead","admin"].includes(name)?"owner":"member","Example "+name]);
  }
  for(const [name,sql] of Object.entries({
    Media:"media_vault_staff values($1)",second:"media_vault_staff values($1)",
    Attendance:"service_attendance_access values($1,true)",Treasury:"treasury_portal_access values($1,'treasury_leader')",
    Pastorate:"pastorate_assignments values($1,true,'Example')","Foundation School":"foundation_teachers values($1,'Example')",
    "Follow-up":"outreach_workers values($1,'Example')",
    Evangelism:"outreach_workers values($1,'Example')",lead:"workspace_private.lead_pastors values($1)",
  })) await db.query("insert into "+sql,[ids[name]]);
  const split=migration("20261216230000_separate_followup_evangelism");
  await db.exec(`
    create table followup_leads(user_id uuid, active boolean);
    create table newcomer_followups(owner_id uuid,status text);
    create table outreach_contacts(assigned_to uuid,completed_at timestamptz);
    create table ministry_followup_requests(assigned_to uuid,completed_at timestamptz);
  `);
  await db.query("insert into followup_leads values($1,true)",[ids["Follow-up"]]);
  if(seedRoster) await seedRoster(db,ids);
  await db.exec(split.split("-- Evangelism sees")[0]+"commit;");
  await db.exec(split.slice(split.indexOf("create or replace view workspace_private.practice_roster"),split.indexOf("create or replace view workspace_private.worker_guidance")));
  async function login(name){
    await db.exec("reset role");
    await db.query("select set_config('request.uid',$1,false)",[ids[name]??""]);
    await db.exec("set role authenticated");
  }
  async function worker(department,action="status",answers=null,attempt=0){
    const args=[department,action,answers?.split(" ")??null,attempt];
    return (await db.query("select public.workspace_practice($1,$2,$3,$4) as result",args)).rows[0].result;
  }
  async function report(){
    return (await db.query("select public.workspace_practice_report() as result")).rows[0].result;
  }
  return {db,ids,login,worker,report};
}
