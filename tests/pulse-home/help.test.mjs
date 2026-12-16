import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = name => readFileSync(new URL("../../src/components/admin/" + name + ".tsx", import.meta.url), "utf8");

test("every Pastor dashboard destination provides contextual help", () => {
  const dashboard = source("PastorDashboard");
  const routes = [...dashboard.matchAll(/(?:case "[^"]+"|default): return ([^;]+);/g)];
  assert.ok(routes.length >= 19);
  for (const [, body] of routes) {
    const screen = body.match(/<([A-Z]\w*)\b/)?.[1];
    assert.ok(screen, body);
    if (screen === "PastoratePilot") {
      assert.match(source(screen), /<PastorateAccess /);
      assert.match(source("PastorateAccess"), /<PulseHint label=/);
    } else {
      assert.match(source(screen), /<PulseHint label=/, screen);
    }
  }
});

test("worker and member entry screens keep guidance beside the task", () => {
  for (const screen of ["PulseHome","MyNextAction","DutyAbsences","DepartmentServiceReports",
    "MemberHome","MemberProfile","FoundationSchool","PulseHelp","InvitationAccept"]) {
    if (screen === "PastoratePilot") {
      assert.match(source(screen), /<PastorateAccess /);
      assert.match(source("PastorateAccess"), /<PulseHint label=/);
    } else {
      assert.match(source(screen), /<PulseHint label=/, screen);
    }
  }
});
