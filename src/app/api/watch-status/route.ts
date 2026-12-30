import { broadcastVideoId, publicBroadcastState, type BroadcastState } from "@/lib/watch-broadcast";

export const dynamic = "force-dynamic";

function statusResponse(videoId: string | null, state: BroadcastState | null) {
  return Response.json({ videoId, state }, {
    headers: { "Cache-Control": state === null ? "public, max-age=0, s-maxage=10" : "public, max-age=0, s-maxage=15" },
  });
}

export async function GET() {
  const videoId = broadcastVideoId(process.env.HBG_BROADCAST_YOUTUBE_ID);
  if (!videoId) return statusResponse(null, null);

  const override = process.env.HBG_BROADCAST_STATE;
  if (override === "live" || override === "replay") return statusResponse(videoId, override);

  try {
    const page = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (page.ok) return statusResponse(videoId, publicBroadcastState(await page.text(), videoId));
  } catch {
    // The Watch Live page keeps its current state and its direct YouTube link.
  }

  return statusResponse(videoId, null);
}
