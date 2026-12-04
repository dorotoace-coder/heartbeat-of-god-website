import type { SupabaseClient } from "@supabase/supabase-js";

/** A successful HTTP response can still mean RLS removed zero rows. */
export async function deleteSermon(client: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await client.from("sermons").delete().eq("id", id).select("id");
  if (error) {
    if (error.code === "23503") {
      throw new Error("This video is still selected for the site. Choose a different featured video before deleting it.");
    }
    throw new Error("The video could not be deleted. Check your connection, sign in again and retry.");
  }
  if (!data || data.length !== 1 || data[0].id !== id) {
    throw new Error("No video was deleted. Your access may have changed, or it may already have been removed. Refresh and try again.");
  }
}
