"use client";
import PulseHint from "./PulseHint";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { watInput, watInstant } from "@/lib/liveSchedule";
import { isZoomInvitation } from "@/lib/liveMeeting";
import { TIME_LABEL } from "@/lib/pulse/labels";

type Meeting = { program: string; title: string; audience: "public" | "restricted"; status: "active" | "inactive" | "upcoming"; invitation_url: string | null; starts_at: string | null; opens_at: string | null };
export default function LiveMeetings() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [message, setMessage] = useState("Loading meetings…");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    void supabase.from("live_meetings").select("program,title,audience,status,invitation_url,starts_at,opens_at").order("program").then(({ data, error }) => {
      if (!current) return;
      setMeetings(data ?? []); setMessage(error ? "Live service links could not load." : "");
    });
    return () => { current = false; };
  }, []);
  function update(program: string, patch: Partial<Meeting>) {
    setMeetings(rows => rows.map(row => row.program === program ? { ...row, ...patch } : row));
    setMessage("");
  }
  async function save(meeting: Meeting) {
    const url = meeting.invitation_url?.trim() || null;
    if ((url && !isZoomInvitation(url)) || (meeting.status === "active" && !url)) {
      setMessage("Enter the complete official Zoom invitation URL before activating."); return;
    }
    if (meeting.opens_at && (!meeting.starts_at || Date.parse(meeting.opens_at)>Date.parse(meeting.starts_at))) {
      setMessage("Planned Zoom opening must be at or before the service start."); return;
    }
    setSaving(true); setMessage("");
    try {
      const { data, error } = await supabase.from("live_meetings").update({ status: meeting.status, invitation_url: url, title: meeting.title.trim(), starts_at: meeting.starts_at, opens_at: meeting.opens_at })
        .eq("program", meeting.program).select("program");
      setMessage(error || data?.length !== 1 ? "Meeting could not be saved. Your details are still here; check your access and retry." : "Meeting saved. The welcome page updates by itself. The host controls joining.");
    } catch { setMessage("Could not confirm the save. Your details are still here; check your connection and retry."); }
    finally { setSaving(false); }
  }
  return <section className="space-y-6"><div className="flex min-w-0 items-center gap-1">
  <h1 className="text-2xl font-semibold">Live service links</h1>
  <PulseHint label="Live service links">Check the service time and when joining opens. Share the public welcome page to keep meeting details private.</PulseHint>
</div>
    <p>Only Sunday service shows on the public Live Church page. Other programs stay private. You set the status by hand; it does not detect Zoom.</p>
    <p>Use the complete official invitation URL. Keep private meetings in separate rooms with their own access.</p>
    <p role="status">{message}</p>
    {!meetings.length && <p>No meetings set up yet.</p>}
    {meetings.map(meeting => <form key={meeting.program} className="space-y-4 rounded-xl border bg-white p-6" onSubmit={event => { event.preventDefault(); void save(meeting); }}>
      <h2 className="text-xl font-semibold">{meeting.title}</h2><p>{meeting.audience === "restricted" ? "Private meeting" : "Public Sunday service"}</p>
      <label className="block">Program name<input data-h-step="Use the programme name visitors should see on the welcome page." required maxLength={120} value={meeting.title} onChange={event => update(meeting.program,{title:event.target.value})} className="mt-2 block w-full rounded border p-3" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Service date and start time ({TIME_LABEL})<input type="datetime-local" value={watInput(meeting.starts_at)} onChange={event => { try { update(meeting.program,{starts_at:watInstant(event.target.value)}); } catch(error) { setMessage((error as Error).message); } }} className="mt-2 block w-full rounded border p-3" /></label>
        <label>Planned Zoom opening ({TIME_LABEL})<input data-h-step="Set the planned opening separately from the service start." type="datetime-local" value={watInput(meeting.opens_at)} onChange={event => { try { update(meeting.program,{opens_at:watInstant(event.target.value)}); } catch(error) { setMessage((error as Error).message); } }} className="mt-2 block w-full rounded border p-3" /></label>
      </div>
      <p className="text-sm">These times appear on the public welcome page for Sunday service. They do not open the room. Set Open now when your host is ready.</p>
      <label className="block">Official invitation URL<input type="password" autoComplete="off" value={meeting.invitation_url ?? ""} onChange={event => update(meeting.program, { invitation_url: event.target.value })} className="mt-2 block w-full rounded border p-3" /></label>
      <label className="block">Meeting status<select value={meeting.status} onChange={event => update(meeting.program, { status: event.target.value as Meeting["status"] })} className="ml-3 rounded border p-3">
        <option value="inactive">Off</option><option value="upcoming">Coming up</option><option value="active">Open now</option>
      </select></label>
      <button disabled={saving} className="rounded bg-pulse-900 px-5 py-3 text-white disabled:opacity-50">{saving ? "Saving…" : `Save ${meeting.title}`}</button>
    </form>)}
  </section>;
}
