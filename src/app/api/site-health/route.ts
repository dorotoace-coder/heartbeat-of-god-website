import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { checkSiteHealth } from "@/lib/site-health";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
/** One indexed, anonymous published-recording read; an empty library is healthy. */
export async function GET() {
  const healthy = isSupabaseConfigured && await checkSiteHealth((signal) => supabase
    .from("sermons").select("id").eq("publication_status", "published").limit(1).abortSignal(signal));
  return Response.json({ healthy }, { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store, max-age=0" } });
}
