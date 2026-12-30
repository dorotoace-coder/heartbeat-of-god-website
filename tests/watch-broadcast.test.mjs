import { test } from "node:test";
import assert from "node:assert/strict";
import { broadcastQueue, broadcastVideoId, publicBroadcastState, selectBroadcast } from "../src/lib/watch-broadcast.ts";

const videoId = "testvideo01";
function watchPage({ live = false, ended = false, status = "OK", embeddable = true } = {}) {
  const player = {
    videoDetails: { videoId },
    playabilityStatus: { status, playableInEmbed: embeddable },
    microformat: {
      playerMicroformatRenderer: {
        liveBroadcastDetails: {
          isLiveNow: live,
          startTimestamp: "2026-12-31T21:00:00Z",
          ...(ended && { endTimestamp: "2026-12-31T23:00:00Z" }),
        },
      },
    },
  };
  return `<script nonce="test">var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>`;
}

test("waiting becomes live only when YouTube reports live and playable", () => {
  assert.equal(publicBroadcastState(watchPage({ status: "LIVE_STREAM_OFFLINE" }), videoId), "waiting");
  assert.equal(publicBroadcastState(watchPage({ live: true, status: "LIVE_STREAM_OFFLINE" }), videoId), null);
  assert.equal(publicBroadcastState(watchPage({ live: true }), videoId), "live");
  assert.equal(publicBroadcastState(watchPage({ live: true, embeddable: false }), videoId), null);
});

test("an ended and playable broadcast is available as a replay", () => {
  assert.equal(publicBroadcastState(watchPage({ ended: true }), videoId), "replay");
  assert.equal(publicBroadcastState(watchPage({ ended: true, status: "ERROR" }), videoId), "ended");
});

test("missing metadata, a different video or an invalid configuration cannot open the player", () => {
  assert.equal(publicBroadcastState("<title>YouTube</title>", videoId), null);
  assert.equal(publicBroadcastState(watchPage({ live: true }), "othervideo1"), null);
  assert.equal(broadcastVideoId(videoId), videoId);
  assert.equal(broadcastVideoId("https://example.org"), null);
});

const queue = [
  { videoId, title: "New Year’s Eve", start: "2026-12-31T21:00:00Z" },
  { videoId: "nextvideo01", title: "Day 1", start: "2027-01-07T05:00:00Z" },
  { videoId: "nextvideo02", title: "Day 2", start: "2027-01-08T05:00:00Z" },
  { videoId: "nextvideo03", title: "Day 3", start: "2027-01-09T05:00:00Z" },
];

test("the lineup keeps existing events, sorts future events and rejects non-YouTube links", () => {
  const serialized = JSON.stringify([queue[3], { ...queue[2], videoId: "https://example.org" }, queue[2], queue[1]]);
  assert.deepEqual(broadcastQueue(queue[0], queue[1], serialized).map(event => event.videoId),
    queue.map(event => event.videoId));
  assert.equal(broadcastQueue(queue[0], queue[1], "{").length, 2);
});

test("an unresolved or still-live broadcast stays selected", async () => {
  const now = Date.parse(queue[1].start);
  for (const state of ["waiting", "live", null]) {
    assert.deepEqual(await selectBroadcast(queue, async id => id === videoId ? state : "waiting", now),
      { videoId, state });
  }
});

test("confirmed endings advance across multiple days without skipping an inconclusive event", async () => {
  const now = Date.parse(queue[2].start);
  const seen = [];
  const selected = await selectBroadcast(queue, async id => {
    seen.push(id);
    if (id === queue[2].videoId) return "live";
    return "ended";
  }, now);
  assert.deepEqual(selected, { videoId: queue[2].videoId, state: "live" });
  assert.deepEqual(seen, queue.map(event => event.videoId));
  assert.deepEqual(await selectBroadcast(queue, async id => id === queue[1].videoId ? null : "replay", now),
    { videoId: queue[1].videoId, state: null });
});

test("only the first future event is checked and the final playable replay is retained", async () => {
  const now = Date.parse(queue[0].start);
  const seen = [];
  assert.deepEqual(await selectBroadcast(queue, async id => {
    seen.push(id);
    return id === videoId ? "ended" : "waiting";
  }, now), { videoId: queue[1].videoId, state: "waiting" });
  assert.deepEqual(seen, queue.slice(0, 2).map(event => event.videoId));
  assert.deepEqual(await selectBroadcast(queue, async () => "replay", Date.parse(queue[3].start)),
    { videoId: queue[3].videoId, state: "replay" });
});
