import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { pageHelp } from "../../src/lib/help/context.ts";
import { setup } from "../workspace-practice/fixture.mjs";

test("H explains recurring duties only when the checklist is available", () => {
  assert.equal(
    pageHelp(["repeat", "prepare"], "copy duties").match?.key,
    "repeat",
  );
  assert.equal(pageHelp(["prepare"], "copy duties").match, null);
});

test(
  "Recurring checklists are atomic, role scoped and safe to retry",
  { skip: !process.env.PGLITE_MODULE },
  async (t) => {
    const { db, ids, login } = await setup();
    t.after(() => db.close());
    const migration = (name) =>
      readFileSync(
        new URL("../../supabase/migrations/" + name + ".sql", import.meta.url),
        "utf8",
      );
    await db.exec(
      "create table pulse_services(id uuid primary key,title text,service_date date,service_time time); create table treasury_expenses(id uuid primary key); grant usage on schema preparation_private to authenticated;",
    );
    const sql = migration("20261206125048_service_preparation");
    await db.exec(
      sql.slice(
        sql.indexOf("create table preparation_private.plans"),
        sql.indexOf("create function preparation_private.lead"),
      ),
    );
    await db.exec(
      sql.slice(
        sql.indexOf("create function preparation_private.manager"),
        sql.indexOf("create function preparation_private.account"),
      ),
    );
    await db.exec(
      migration("20261213200316_duty_absence").split(
        "alter table duty_absence_private.routes",
      )[0] + "commit;",
    );
    await db.exec(migration("20261216050000_repeat_service_duties"));
    const [source, first, second, third] = Array.from(
      { length: 4 },
      randomUUID,
    ).sort();
    const task = randomUUID(),
      request = randomUUID();
    for (const [i, id] of [source, first, second, third].entries()) {
      await db.query(
        "insert into pulse_services values($1,'Example service',current_date+$2::int,$3)",
        [id, i * 7, i ? "10:30" : "09:00"],
      );
    }
    await db.query(
      "insert into preparation_private.plans(service_id,coordinator_id,service_at) select id,$1,(service_date+service_time) at time zone 'Africa/Lagos' from pulse_services where id in ($2,$3)",
      [ids.second, source, first],
    );
    await db.query(
      `insert into preparation_private.tasks(id,service_id,title,category,owner_id,backup_id,due_at,arrival_at,response,backup_response,status,note)
    select $1,service_id,'Example task','people',$2,$3,service_at-interval '2 days',service_at-interval '1 hour','accepted','accepted','done','Example note'
    from preparation_private.plans where service_id=$4`,
      [task, ids.Media, ids.Attendance, source],
    );
    await db.query(
      "insert into preparation_private.funding(task_id,requested_by,amount,currency) values($1,$2,1,'CAD')",
      [task, ids.Media],
    );
    const dates = (
      await db.query(
        "select id,case when id=$1 then 1 else 0 end as version,(service_date+service_time) at time zone 'Africa/Lagos' as starts from pulse_services where id<>$2 order by service_date",
        [first, source],
      )
    ).rows;
    const apply = (
      key = request,
      targets = dates,
      items = [{ id: task, version: 1 }],
    ) =>
      db.query("select public.repeat_service_duties($1,$2,1,$3,$4) as count", [
        key,
        source,
        JSON.stringify(items),
        JSON.stringify(targets),
      ]);
    await db.exec("set role anon");
    await assert.rejects(apply(), /permission denied/);
    await login("Media");
    await assert.rejects(apply(), /Manage both/);
    await login("second");
    await assert.rejects(apply(), /Manage both/);
    await db.exec("reset role");
    await db.query(
      "insert into duty_absence_private.notices(service_id,worker_id,reason) values($1,$2,'other')",
      [third, ids.Attendance],
    );
    await login("lead");
    await assert.rejects(apply(), /unavailable/);
    await db.exec("reset role");
    assert.equal(
      (await db.query("select * from preparation_private.tasks")).rows.length,
      1,
    );
    assert.equal(
      (await db.query("select * from preparation_private.plans")).rows.length,
      2,
    );
    await db.exec("delete from duty_absence_private.notices");
    await login("lead");
    await assert.rejects(
      apply(request, dates, [{ id: task, version: 2 }]),
      /duty changed/,
    );
    await assert.rejects(
      apply(request, [{ ...dates[0], version: 0 }]),
      /service changed/,
    );
    assert.equal((await apply()).rows[0].count, 3);
    assert.equal((await apply()).rows[0].count, 3);
    await assert.rejects(apply(request, [dates[0]]), /Cannot repeat/);
    await assert.rejects(apply(randomUUID(), [dates[0]]), /already exists/);
    await db.exec("reset role");
    const copies = (
      await db.query(
        `select t.*,p.coordinator_id,p.service_at-t.due_at=interval '2 days' as due_ok,
    p.service_at-t.arrival_at=interval '1 hour' as arrival_ok from preparation_private.tasks t
    join preparation_private.plans p using(service_id) where service_id<>$1`,
        [source],
      )
    ).rows;
    assert.equal(copies.length, 3);
    for (const row of copies) {
      assert.ok(row.due_ok && row.arrival_ok);
      assert.equal(row.coordinator_id, ids.second);
      assert.equal(row.response, "pending");
      assert.equal(row.backup_response, "pending");
      assert.equal(row.status, "todo");
      assert.equal(row.note, "");
    }
    assert.equal(
      (await db.query("select * from preparation_private.funding")).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select * from preparation_private.audit where action='repeat_duty'",
        )
      ).rows.length,
      3,
    );
    await db.exec(
      "update preparation_private.tasks set backup_response='declined' where status='done'",
    );
    await db.query(
      "delete from preparation_private.tasks where service_id=$1",
      [first],
    );
    await db.query(
      "update pulse_services set title='Different service' where id=$1",
      [first],
    );
    await login("second");
    await assert.rejects(apply(randomUUID(), [dates[0]]), /service changed/);
    await db.exec("reset role");
    await db.query(
      "update pulse_services set title='Example service' where id=$1",
      [first],
    );
    await db.query(
      "update preparation_private.tasks set due_at=now()-interval '30 days' where id=$1",
      [task],
    );
    await login("second");
    await assert.rejects(
      apply(randomUUID(), [dates[0]]),
      /deadline or arrival/,
    );
    await db.exec("reset role");
    await db.query(
      "update preparation_private.tasks set due_at=now() where id=$1",
      [task],
    );
    await db.query(
      "update auth.users set banned_until=now()+interval '2 days' where id=$1",
      [ids.Media],
    );
    await login("second");
    await assert.rejects(apply(randomUUID(), [dates[0]]), /unavailable/);
    await db.exec("reset role");
    await db.query("update auth.users set banned_until=null where id=$1", [
      ids.Media,
    ]);
    await login("second");
    assert.equal((await apply(randomUUID(), [dates[0]])).rows[0].count, 1);
    await db.exec("reset role");
    assert.equal(
      (
        await db.query(
          "select backup_id from preparation_private.tasks where service_id=$1",
          [first],
        )
      ).rows[0].backup_id,
      null,
    );
  },
);
