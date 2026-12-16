import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setup } from "./workspace-practice/fixture.mjs";
import { pageHelp } from "../src/lib/help/context.ts";

test("H only explains concerns on the request screen", () => {
  assert.equal(pageHelp(["concern"], "report a concern").match?.key, "concern");
  assert.equal(pageHelp(["prepare"], "report a concern").match, null);
});

test(
  "requests stay with the selected active reviewer",
  { skip: !process.env.PGLITE_MODULE },
  async (t) => {
    const { db, ids, login } = await setup();
    t.after(() => db.close());
    await db.exec(
      "alter table auth.users add column email text, add column deleted_at timestamptz; update auth.users set email=id::text;",
    );
    await db.exec(
      readFileSync(
        new URL(
          "../supabase/migrations/20261216060000_conduct_requests.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const rpc = async (
      action = "read",
      target = null,
      route = null,
      contact = null,
    ) =>
      (
        await db.query("select public.conduct_requests($1,$2,$3,$4) as res", [
          action,
          target,
          route,
          contact,
        ])
      ).rows[0].res;
    const send = () => rpc("send", ids.second, "independent", ids.member);
    await db.exec("set role anon");
    await assert.rejects(rpc(), { code: "42501" });
    await login("member");
    assert.equal((await rpc()).routes.length, 0);
    await assert.rejects(send(), { code: "42501" });
    await db.exec("reset role");
    await db.query(
      "insert into workspace_private.conduct_reviewers values($1,'pastoral','Reviewer A',true),($2,'independent','Reviewer B',true)",
      [ids.lead, ids.second],
    );
    await login("member");
    await assert.rejects(
      db.query("select * from workspace_private.conduct_requests"),
      { code: "42501" },
    );
    await assert.rejects(rpc("send", ids.lead, "independent", ids.member), {
      code: "42501",
    });
    await assert.rejects(rpc("send", ids.second, "independent", ids.admin), {
      code: "42501",
    });
    const first = await send();
    const id = first.items[0].id;
    assert.equal((await send()).items.length, 1);
    for (const role of ["lead", "admin", "Media", "member"]) {
      await login(role);
      if (role !== "member") assert.deepEqual((await rpc()).items, []);
      await assert.rejects(rpc("acknowledge", id), { code: "42501" });
    }
    await login("second");
    assert.equal((await rpc()).items[0].contact, ids.member);
    await assert.rejects(rpc("close", id), { code: "42501" });
    assert.equal(
      (await rpc("acknowledge", id)).items[0].status,
      "Acknowledged",
    );
    await db.exec(
      "reset role;update workspace_private.conduct_reviewers set active=false where route='independent'",
    );
    await login("second");
    assert.deepEqual((await rpc()).items, []);
    await login("member");
    assert.equal((await rpc()).items[0].status, "Reviewer unavailable");
    await db.exec("reset role");
    await db.query(
      "insert into workspace_private.conduct_reviewers values($1,'independent','Reviewer C',true)",
      [ids.Media],
    );
    await login("Media");
    assert.deepEqual((await rpc()).items, []);
    await db.exec(
      "reset role;update workspace_private.conduct_reviewers set active=false where label='Reviewer C';update workspace_private.conduct_reviewers set active=true where label='Reviewer B'",
    );
    await login("second");
    await rpc("follow", id);
    await rpc("close", id);
    await db.exec("reset role");
    assert.equal(
      (await db.query("select contact from workspace_private.conduct_requests"))
        .rows[0].contact,
      null,
    );
    await login("member");
    assert.equal((await rpc()).items[0].status, "Closed");
    await rpc("send", ids.lead, "pastoral", ids.member);
    await login("lead");
    assert.equal((await rpc()).items.length, 1);
  },
);
