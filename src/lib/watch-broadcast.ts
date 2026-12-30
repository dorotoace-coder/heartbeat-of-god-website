export type BroadcastState = "waiting" | "live" | "replay";
export type YouTubeBroadcastState = BroadcastState | "ended";

export async function selectBroadcast(
  currentId: string | null,
  nextId: string | null,
  getState: (id: string) => Promise<YouTubeBroadcastState | null>,
) {
  if (!currentId) return { videoId: null, state: null };
  const current = await getState(currentId);
  if ((current === "replay" || current === "ended") && nextId && nextId !== currentId) {
    const next = await getState(nextId);
    return { videoId: nextId, state: next === "ended" ? null : next };
  }
  return { videoId: currentId, state: current === "ended" ? null : current };
}

export function broadcastVideoId(value: string | undefined): string | null {
  return value && /^[A-Za-z0-9_-]{11}$/.test(value) ? value : null;
}

/** Read the configured video's public player metadata. Missing or changed markup is inconclusive. */
export function publicBroadcastState(html: string, videoId: string): YouTubeBroadcastState | null {
  const playerJson = html.match(/\bvar ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});\s*<\/script>/)?.[1];
  if (!playerJson) return null;

  try {
    const player = JSON.parse(playerJson);
    if (player?.videoDetails?.videoId !== videoId) return null;

    const details = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
    const playability = player.playabilityStatus;
    if (!details) return null;
    if (details.isLiveNow === false && Number.isFinite(Date.parse(details.endTimestamp))) {
      return playability?.status === "OK" && playability?.playableInEmbed !== false ? "replay" : "ended";
    }
    if (playability?.playableInEmbed === false) return null;
    if (playability?.status === "OK") {
      if (details.isLiveNow === true && !details.endTimestamp) return "live";
    }
    return details.isLiveNow === false && !details.endTimestamp &&
      playability?.status === "LIVE_STREAM_OFFLINE" ? "waiting" : null;
  } catch {
    return null;
  }
}
