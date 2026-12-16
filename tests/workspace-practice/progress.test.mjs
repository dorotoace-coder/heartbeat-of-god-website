import test from "node:test";
import assert from "node:assert/strict";
import {assignments,setup} from "./fixture.mjs";

test("practice is scoped, assessed in order and visible to the Lead Pastor only", {skip:!process.env.PGLITE_MODULE}, async t=>{
  const {db,login,worker,report,ids}=await setup();
  t.after(()=>db.close());
  await login("lead");
  const initial=await report();
  assert.equal(initial.length,8);
  assert.ok(initial.every(row=>!row.started_at));
  for(const role of ["member","admin","unknown"]){
    await login(role);
    await assert.rejects(report,/Lead Pastor/);
    await assert.rejects(worker("Treasury","start"),/assignment/);
  }
  await db.exec("set role anon");
  await assert.rejects(report,/permission denied/);
  await assert.rejects(worker("Media"),/permission denied/);
  for(const [department,[,practice,answers]] of Object.entries(assignments)){
    await login(department);
    await assert.rejects(report,/Lead Pastor/);
    await assert.rejects(db.exec("select * from workspace_private.practice_roster"),/permission denied/);
    await assert.rejects(db.exec("delete from workspace_private.practice_progress"),/permission denied/);
    await assert.rejects(worker(department==="Media"?"Treasury":"Media","start"),/assignment/);
    await assert.rejects(worker(department,"assess",answers),/Start practice/);
    assert.ok((await worker(department,"start")).started_at);
    await assert.rejects(worker(department,"practice","a"),/both answers/);
    await assert.rejects(worker(department,"practice","a invalid"),/both answers/);
    assert.equal((await worker(department,"practice","a a")).practised_at,null);
    await assert.rejects(worker(department,"assess",answers),/Complete practice/);
    assert.ok((await worker(department,"practice",practice)).practised_at);
    const retry=await worker(department,"assess","a a");
    assert.equal(retry.completed_at,null);
    assert.equal(retry.attempts,1);
    assert.deepEqual(await worker(department,"assess",answers),retry);
    const done=await worker(department,"assess",answers,1);
    assert.equal(done.score,2);
    assert.ok(done.completed_at);
    assert.deepEqual(await worker(department,"assess","a a",2),done);
    assert.deepEqual(await worker(department),done);
  }
  await login("second");
  assert.equal((await worker("Media")).started_at,null);
  await login("lead");
  assert.equal((await report()).filter(r=>r.completed_at).length,7);
  await db.exec("reset role; update pastorate_assignments set active=false");
  await db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[ids.Media]);
  for(const role of ["Media","Pastorate"]){
    await login(role);
    await assert.rejects(worker(role),/assignment/);
  }
  await login("lead");
  assert.equal((await report()).length,6);
});
