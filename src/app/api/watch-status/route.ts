import { broadcastVideoId, publicBroadcastState, selectBroadcast } from "@/lib/watch-broadcast";

export const dynamic = "force-dynamic";

async function getState(videoId: string) {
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

export async function GET() {
  const currentId = broadcastVideoId(process.env.HBG_BROADCAST_YOUTUBE_ID);
  const nextId = broadcastVideoId(process.env.HBG_NEXT_BROADCAST_YOUTUBE_ID);
  const override = process.env.HBG_BROADCAST_STATE;
  const status = await selectBroadcast(currentId, nextId, (id) => {
    if (id === currentId && (override === "live" || override === "replay")) return Promise.resolve(override);
    return getState(id);
  });

  return Response.json(status, {
    headers: { "Cache-Control": status.state === null ? "public, max-age=0, s-maxage=10" : "public, max-age=0, s-maxage=15" },
  });
}
