import assert from "node:assert/strict";
import test from "node:test";
import { dailyCounts, dutyDraft, guestDraft, prayerIntake, replyPreview } from "../src/lib/whatsapp/drafts.ts";

const day = 86400000;
const consent = { person: "worker", phone: "+" + "1".repeat(11), purpose: "guest",
  verifiedAt: 1, grantedAt: 2, revokedAt: null };
const worker = { ...consent, purpose: "duty" };
const task = { serviceActive: true, scope: "service", owner_id: worker.person, id: "task",
  service_id: "service", version: 2, cancelled: false, status: "todo", response: "pending" };

test("only the current visit milestone is drafted, once per supplied history", () => {
  for (const n of [0, 2, 7]) {
    const now = 3 + day * n;
    const draft = guestDraft(consent, 3, now, new Set());
    assert.equal(draft.day, n);
    assert.equal(draft.state, "draft");
    assert.equal(guestDraft(consent, 3, now, new Set([draft.key])), null);
  }
  for (const n of [-1, 1, 3, 8]) assert.equal(guestDraft(consent, 3, 3 + day*n, new Set()), null);
});
test("consent is purpose specific, verified and revocable", () => {
  for (const change of [{ revokedAt: 3 }, { verifiedAt: 0 }, { phone: "invalid" }, { grantedAt: 9 }, worker])
    assert.equal(guestDraft({ ...consent, ...change }, 3, 4, new Set()), null);
});
test("prayer intake requires permission and daily summaries exclude content", () => {
  assert.equal(prayerIntake("example", false), null);
  assert.equal(prayerIntake(" ", true), null);
  assert.equal(prayerIntake("example", true).visibility, "private");
  assert.deepEqual(dailyCounts(["prayer", "cover", "cover"]), { prayer: 1, cover: 2, guest: 0, duty: 0 });
});
test("assignment replies preview existing Pulse responses without writing", () => {
  const { key, state } = dutyDraft(worker, task, 4);
  assert.equal(state, "awaiting_template");
  const preview = (action) => replyPreview(worker, task, 4, key, action);
  assert.equal(preview("confirm").p_body.response, "accepted");
  assert.equal(preview("need_cover").p_body.response, "declined");
  assert.equal(preview("unknown"), null);
  for (const change of [{ scope: "treasury" }, { version: 3 }, { owner_id: "other" },
    { cancelled: true }, { response: "accepted" }, { serviceActive: false }, { status: "done" }])
    assert.equal(replyPreview(worker, { ...task, ...change }, 4, key, "confirm"), null);
  assert.equal(replyPreview({ ...worker, revokedAt: 3 }, task, 4, key, "confirm"), null);
});
test("front desk is hidden by default and rejects arbitrary links", async () => {
  for (const [i, value] of ["", "https://example.org", consent.phone].entries()) {
    process.env.NEXT_PUBLIC_WHATSAPP_FRONT_DESK = value;
    const site = await import("../src/lib/site.ts?case=" + i);
    assert.equal(site.FRONT_DESK_URL, i === 2 ? "https://wa.me/" + consent.phone.slice(1) : "");
    assert.equal(site.SITE_NAME, "Heartbeat of God");
    assert.equal(site.MINISTRY_EMAIL, "info@heartbeatofgod.ca");
  }
});
