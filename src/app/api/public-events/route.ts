import { getUpcomingEvents } from "@/lib/data";
export const dynamic = "force-dynamic";
/** Public event fields only; no registrations or member records. */
export async function GET() {
  const events = await getUpcomingEvents(12);
  return Response.json(events, { headers: { "Cache-Control": "public, max-age=30, s-maxage=30" } });
}
