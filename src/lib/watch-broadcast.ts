export type BroadcastState = "waiting" | "live" | "replay";
export type YouTubeBroadcastState = BroadcastState | "ended";

export type ScheduledBroadcast = { videoId: string; title: string; start: string | null };

export function broadcastQueue(
  current: { videoId: string | undefined; title: string | undefined; start: string | undefined },
  next: { videoId: string | undefined; title: string | undefined; start: string | undefined },
  serialized: string | undefined,
): ScheduledBroadcast[] {
  let entries: unknown = [];
  try {
    entries = serialized ? JSON.parse(serialized) : [];
  } catch {
    // Keep the existing broadcasts if the additional lineup is invalid.
  }

  const seen = new Set<string>();
  const queue: ScheduledBroadcast[] = [];
  const lineup = [current, next, ...(Array.isArray(entries) ? entries.slice(0, 32) : [])];
  for (const [index, entry] of lineup.entries()) {
    if (!entry || typeof entry !== "object") continue;
    const { videoId, title, start } = entry as Partial<ScheduledBroadcast>;
    if (typeof videoId !== "string" || !broadcastVideoId(videoId) || seen.has(videoId)) continue;
    const validTitle = typeof title === "string" && title.trim() && title.length <= 150 ? title.trim() : null;
    const validStart = typeof start === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(start) &&
      Number.isFinite(Date.parse(start)) ? new Date(start).toISOString() : null;
    if (index >= 2 && (!validTitle || !validStart)) continue;

    queue.push({ videoId, title: validTitle || "You’re welcome here", start: validStart });
    seen.add(videoId);
  }
  return queue.sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
}

export function configuredBroadcastQueue() {
  return broadcastQueue(
    { videoId: process.env.HBG_BROADCAST_YOUTUBE_ID, title: process.env.HBG_BROADCAST_TITLE, start: process.env.HBG_BROADCAST_START },
    { videoId: process.env.HBG_NEXT_BROADCAST_YOUTUBE_ID, title: process.env.HBG_NEXT_BROADCAST_TITLE, start: process.env.HBG_NEXT_BROADCAST_START },
    process.env.HBG_PUBLIC_BROADCAST_QUEUE,
  );
}

export async function selectBroadcast(
  queue: ScheduledBroadcast[],
  getState: (id: string) => Promise<YouTubeBroadcastState | null>,
  now = Date.now(),
) {
  const firstFuture = queue.findIndex(({ start }) => start !== null && Date.parse(start) > now);
  // Check elapsed events and at most the first future event, which may open early.
  const candidates = firstFuture === -1 ? queue : queue.slice(0, firstFuture + 1);
  const states = await Promise.all(candidates.map(({ videoId }) => getState(videoId)));
  for (const [index, { videoId }] of candidates.entries()) {
    const state = states[index];
    if (state !== "replay" && state !== "ended") return { videoId, state };
  }

  const latest = candidates.at(-1);
  return { videoId: latest?.videoId ?? null, state: states.at(-1) === "replay" ? "replay" as const : null };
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
