"use client";
import { useEffect, useState } from "react";
import { Video } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buttonClass } from "@/components/ui/Button";

/** Only public availability is loaded here; invitations are resolved on click. */
export default function ZoomJoinButton() {
  const [status, setStatus] = useState("inactive");
  useEffect(() => {
    let current = true;
    async function refresh() {
      try {
        const { data, error } = await supabase.rpc("public_live_meeting");
        if (current) setStatus(!error && data && ["active", "upcoming"].includes(data.status) ? data.status : "inactive");
      } catch { if (current) setStatus("inactive"); }
    }
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 60000);
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { current = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, []);
  if (status === "inactive") return null;
  return <a href={status === "active" ? "/live/join" : "/live"}
    target={status === "active" ? "_blank" : undefined} rel="noopener noreferrer"
    className={buttonClass("ghost-light")}>
    <Video size={18} aria-hidden />{status === "active" ? "Join live on Zoom" : "Upcoming Zoom service"}
    {status === "active" && <span className="sr-only"> (opens Zoom in a new tab)</span>}
  </a>;
}
