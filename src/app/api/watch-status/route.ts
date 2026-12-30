import { unstable_cache } from "next/cache";
import { configuredBroadcastQueue, publicBroadcastState, selectBroadcast, type YouTubeBroadcastState } from "@/lib/watch-broadcast";

export const dynamic = "force-dynamic";

async function readYouTubeState(videoId: string) {
  try {
    const page = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (page.ok) return publicBroadcastState(await page.text(), videoId);
  } catch {
    // Keep the current selection when YouTube status is unavailable.
  }
  return null;
}

class BroadcastStillOpen extends Error {
  constructor(readonly state: YouTubeBroadcastState | null) {
    super("Broadcast has no confirmed end");
  }
}

// Persist confirmed ends so previous broadcasts do not need to be fetched on every check.
const readEndedState = unstable_cache(async (videoId: string) => {
  const state = await readYouTubeState(videoId);
  if (state === "replay" || state === "ended") return state;
  throw new BroadcastStillOpen(state);
}, ["watch-live-confirmed-end"], { revalidate: 86400 });

async function getState(videoId: string) {
  try {
    return await readEndedState(videoId);
  } catch (error) {
    return error instanceof BroadcastStillOpen ? error.state : null;
  }
}

export async function GET() {
  const queue = configuredBroadcastQueue();
  const override = process.env.HBG_BROADCAST_STATE;
  const status = await selectBroadcast(queue, (id) => {
    if (id === process.env.HBG_BROADCAST_YOUTUBE_ID && (override === "live" || override === "replay")) {
      return Promise.resolve(override);
    }
    return getState(id);
  });

  return Response.json(status, {
    headers: { "Cache-Control": status.state === null ? "public, max-age=0, s-maxage=10" : "public, max-age=0, s-maxage=15" },
  });
}
