import type { SupabaseClient } from "@supabase/supabase-js";

/** Withdraw only the website listing, preserving its links and original media. */
export async function withdrawRecording(client: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await client.from("sermons")
    .update({ publication_status: "draft" }).eq("id", id).select("id,publication_status").single();
  if (error || data?.id !== id || data.publication_status !== "draft") {
    throw new Error("Could not remove this recording from the website. It is still listed here; check your connection and retry.");
  }
}
