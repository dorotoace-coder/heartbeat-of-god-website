import { test } from "node:test";
import assert from "node:assert/strict";
import { broadcastVideoId, publicBroadcastState, selectBroadcast } from "../src/lib/watch-broadcast.ts";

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

test("live or inconclusive current status keeps the current broadcast", async () => {
  const next = "nextvideo01";
  for (const state of ["waiting", "live", null]) {
    assert.deepEqual(await selectBroadcast(videoId, next, async id => {
      assert.equal(id, videoId);
      return state;
    }), { videoId, state });
  }
});

test("a confirmed finish advances to the next event, even before a replay is playable", async () => {
  const next = "nextvideo01";
  assert.deepEqual(await selectBroadcast(videoId, next, async id => id === videoId ? "ended" : "waiting"),
    { videoId: next, state: "waiting" });
  assert.deepEqual(await selectBroadcast(videoId, next, async id => id === videoId ? "replay" : null),
    { videoId: next, state: null });
  assert.deepEqual(await selectBroadcast(videoId, next, async id => id === videoId ? "replay" : "live"),
    { videoId: next, state: "live" });
});
