import {readFileSync} from "node:fs";
import {setup} from "./fixture.mjs";

export async function guidanceFixture(){
  const fixture=await setup();
  const {db}=fixture;
  await db.exec(`
    create schema training_private;
    create table training_modules(id text, revision integer,status text);
    create table training_learners(id uuid,user_id uuid);
    create table training_enrolments(learner_id uuid,module_id text,reviewer_id uuid);
    create function training_private.owns(uuid) returns boolean language sql as $$select false$$;
    create table training_progress(learner_id uuid,module_id text,revision integer,quiz_passed boolean,approved_at timestamptz);
  `);
  const migration=file=>readFileSync(new URL("../../supabase/migrations/"+file+".sql",import.meta.url),"utf8");
  await db.exec(migration("20261203004958_scoped_training_help").split("alter policy training_library_read")[0]+"commit;");
  await db.exec(migration("20261216020000_worker_guidance"));
  const split=migration("20261216230000_separate_followup_evangelism");
  await db.exec(split.slice(split.indexOf("create or replace function training_private.assigned_module"),split.indexOf("create or replace function training_private.help_allowed")));
  await db.exec(split.slice(split.indexOf("create or replace view workspace_private.worker_guidance"),split.indexOf("create or replace function public.pastor_staff_access")));
  async function guide(action="next",department=null,kind=null,revision=null){
    return (await db.query("select public.worker_guidance($1,$2,$3,$4) as result",[action,department,kind,revision])).rows[0].result;
  }
  return {...fixture,guide};
}
