import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "../workspace-practice/fixture.mjs";
import { pageHelp } from "../../src/lib/help/context.ts";

test("H limits arrival guidance to rendered prompts", () => {
  assert.equal(pageHelp(["arrival"], "running late").match?.key, "arrival");
  assert.equal(pageHelp(["prepare"], "running late").match, null);
});
test(
  "only confirmed arrivals count, once per service, with scoped review",
  { skip: !process.env.PGLITE_MODULE },
  async (t) => {
    const { db, ids, login } = await setup();
    t.after(() => db.close());
    const migration = (n) =>
      readFileSync(
        new URL("../../supabase/migrations/" + n + ".sql", import.meta.url),
        "utf8",
      );
    await db.exec(
      "alter table auth.users add column deleted_at timestamptz; create table pulse_services(id uuid primary key,title text,service_date date,service_time time); create table treasury_expenses(id uuid primary key); grant usage on schema preparation_private to authenticated;",
    );
    const prep = migration("20261206125048_service_preparation");
    await db.exec(
      prep.slice(
        prep.indexOf("create table preparation_private.plans"),
        prep.indexOf("create function preparation_private.lead"),
      ),
    );
    await db.exec(
      migration("20261213200316_duty_absence").split(
        "alter table duty_absence_private.routes",
      )[0] + "commit;",
    );
    await db.exec(
      "create table training_learners(id uuid primary key,user_id uuid unique,display_name text,active boolean);",
    );
    await db.exec(
      migration("20261128020000_worker_service_checkin").split(
        "alter table public.worker_service_checkins",
      )[0] + "commit;",
    );
    await db.exec(migration("20261216070000_worker_punctuality"));
    const worker = ids.Media,
      learner = randomUUID();
    await db.query(
      "insert into training_learners values($1,$2,'Example',true)",
      [learner, worker],
    );
    await db.query("insert into duty_absence_private.routes values($1,$2)", [
      worker,
      ids.second,
    ]);
    const services = [];
    const read = async (action = "read", service = null, eta = null) =>
      (
        await db.query(
          "select public.worker_punctuality($1,$2,$3,$4) as result",
          [action, service, worker, eta],
        )
      ).rows[0].result.rows;
    for (const age of [0, 1, 2, 3, 29, 30, 5, 6, 7]) {
      const id = (services[age] = randomUUID());
      await db.query(
        "insert into pulse_services values($1,'Example',(now() at time zone 'Africa/Lagos')::date-$2::int,'09:00')",
        [id, age],
      );
      await db.query(
        "insert into preparation_private.plans select id,$2,(service_date+service_time) at time zone 'Africa/Lagos' from pulse_services where id=$1",
        [id, ids.lead],
      );
      await db.query(
        "insert into preparation_private.tasks(id,service_id,title,category,owner_id,due_at,arrival_at,response,cancelled) select gen_random_uuid(),service_id,'Example','people',$2,service_at,service_at-n*interval '1 hour',$3,$4 from preparation_private.plans cross join generate_series(1,2)n where service_id=$1",
        [id, worker, age === 6 ? "pending" : "accepted", age === 7],
      );
      if (age !== 0 && age !== 5)
        await db.query(
          "insert into worker_service_checkins(learner_id,service_id,arrived_at,recorded_by) select $1,service_id,service_at-interval '119 minutes',$3 from preparation_private.plans where service_id=$2",
          [learner, id, ids.lead],
        );
    }
    await db.exec("set role anon");
    await assert.rejects(read(), { code: "42501" });
    await login("Media");
    await read("check_in_on_arrival");
    assert.equal(
      (await db.query("select public.worker_punctuality() as result")).rows[0]
        .result.lesson,
      false,
    );
    const rows = await read();
    assert.equal(rows.length, 5);
    assert.equal(rows[0].total, 4);
    assert.equal(rows.find((r) => r.today).late, false);
    await assert.rejects(read("excuse", services[1]), { code: "42501" });
    await assert.rejects(read("eta", services[1], "08:30"), { code: "42501" });
    await assert.rejects(read("eta", services[0], "05:00"), { code: "42501" });
    assert.equal((await read("emergency", services[1]))[0].total, 3);
    await login("admin");
    assert.deepEqual(await read(), []);
    await assert.rejects(read("count", services[1]), { code: "42501" });
    await login("second");
    assert.equal((await read("excuse", services[1]))[0].total, 3);
    await read("conversation", services[2]);
    await read("count", services[1]);
    await assert.rejects(read("plan", services[1]), { code: "42501" });
    await login("lead");
    await read("plan", services[1]);
    await db.exec(
      "reset role;update pulse_services set service_date=service_date-31;update preparation_private.plans set service_at=service_at-interval '31 days';update preparation_private.tasks set arrival_at=arrival_at-interval '31 days';update worker_service_checkins set arrived_at=arrived_at-interval '31 days'",
    );
    await login("lead");
    assert.equal((await read())[0].total, 0);
    assert.equal((await read())[0].review, "plan");
    await read("resolved", services[1]);
    assert.deepEqual(await read(), []);
    await db.exec(
      "reset role;update pulse_services set service_date=service_date+31;update preparation_private.plans set service_at=service_at+interval '31 days';update preparation_private.tasks set arrival_at=arrival_at+interval '31 days';update worker_service_checkins set arrived_at=arrived_at+interval '31 days'",
    );
    await db.exec(
      "reset role;update worker_service_checkins set arrived_at=arrived_at-interval '1 minute';",
    );
    await login("Media");
    assert.equal((await read())[0].total, 0);
    await login("second");
    assert.deepEqual(await read(), []);
    async function delay(service) {
      await db.exec("reset role");
      await db.query(
        "update worker_service_checkins set arrived_at=arrived_at+interval '1 minute' where service_id=$1",
        [service],
      );
      await login("second");
    }
    await delay(services[3]);
    assert.deepEqual(await read(), []);
    await assert.rejects(read("excuse", services[3]), { code: "42501" });
    await login("Media");
    assert.equal((await read())[0].total, 1);
    await delay(services[2]);
    assert.equal((await read()).length, 2);
    assert.equal((await read())[0].total, 2);
    await assert.rejects(read("conversation", services[2]), { code: "42501" });
    await db.exec("reset role");
    await db.query("update duty_absence_private.routes set leader_id=$1", [
      ids.Attendance,
    ]);
    await login("second");
    assert.deepEqual(await read(), []);
    await login("Attendance");
    assert.equal((await read()).length, 2);
    await db.exec(
      "reset role; delete from duty_absence_private.routes;update worker_service_checkins set arrived_at=arrived_at+interval '1 minute'",
    );
    await login("second");
    assert.deepEqual(await read(), []);
    await assert.rejects(read("excuse", services[2]), { code: "42501" });
  },
);
