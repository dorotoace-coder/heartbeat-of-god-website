export type BroadcastState = "waiting" | "live" | "replay";

export function broadcastVideoId(value: string | undefined): string | null {
  return value && /^[A-Za-z0-9_-]{11}$/.test(value) ? value : null;
}

/** Read the configured video's public player metadata. Missing or changed markup is inconclusive. */
export function publicBroadcastState(html: string, videoId: string): BroadcastState | null {
  const playerJson = html.match(/\bvar ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});\s*<\/script>/)?.[1];
  if (!playerJson) return null;

  try {
    const player = JSON.parse(playerJson);
    if (player?.videoDetails?.videoId !== videoId) return null;

    const details = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
    const playability = player.playabilityStatus;
    if (!details || playability?.playableInEmbed === false) return null;
    if (playability?.status === "OK") {
      if (details.isLiveNow === true && !details.endTimestamp) return "live";
      if (details.isLiveNow === false && details.endTimestamp) return "replay";
    }
    return details.isLiveNow === false && !details.endTimestamp &&
      playability?.status === "LIVE_STREAM_OFFLINE" ? "waiting" : null;
  } catch {
    return null;
  }
}
