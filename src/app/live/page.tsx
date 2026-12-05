import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LiveWelcome from "@/components/site/LiveWelcome";
import { supabase } from "@/lib/supabase";
import { publicMeeting } from "@/lib/liveSchedule";
import { SITE_URL } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Live Church · You’re welcome here",
  description: "See our next service details, invite a friend and join Heartbeat of God on Zoom when joining opens.",
  alternates: { canonical: `${SITE_URL}/live` },
};
export default async function LivePage() {
  const { data, error } = await supabase.rpc("public_live_meeting");
  return <><Navbar /><main id="main-content" className="hero-aura min-h-screen px-5 pb-20 pt-32 text-white sm:px-8 sm:pt-40"><LiveWelcome initial={publicMeeting(error ? null : data)} /></main><Footer /></>;
}
