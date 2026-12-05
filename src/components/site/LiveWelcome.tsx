"use client";
import { useEffect, useState } from "react";
import { CalendarDays, Clock3, Video, Heart } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMeeting, scheduleLabel, type PublicMeeting } from "@/lib/liveSchedule";
import { SITE_URL } from "@/lib/site";
import { buttonClass } from "@/components/ui/Button";
import ShareButtons from "./ShareButtons";

export default function LiveWelcome({ initial }: { initial: PublicMeeting }) {
  const [meeting, setMeeting] = useState(initial);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    async function refresh() {
      try {
        const result = await supabase.rpc("public_live_meeting");
        if (current) { setNow(Date.now()); setMeeting(result.error ? publicMeeting(null) : publicMeeting(result.data)); }
      } catch { if (current) setMeeting(publicMeeting(null)); }
    }
    void refresh(); const timer = window.setInterval(() => { void refresh(); },30000);
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange",visible);
    return () => { current=false; window.clearInterval(timer); document.removeEventListener("visibilitychange",visible); };
  },[]);
  const open = meeting.status === "active";
  const start = meeting.starts_at && (open || now === null || Date.parse(meeting.starts_at)>now) ? meeting.starts_at : null;
  const opening = start && meeting.opens_at ? meeting.opens_at : null;
  const title = open ? "Come in. You’re welcome here." : "A place is waiting for you.";
  return <section className="mx-auto max-w-4xl text-center">
    <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold-soft">HBG Live Church</p>
    <h1 className="mt-4 font-headline text-4xl sm:text-6xl">{title}</h1>
    <p className="mx-auto mt-5 max-w-xl leading-relaxed text-white/75">Join our church family for worship, the Word and prayer. Wherever you are joining from, you belong here.</p>
    <div className="relative mt-9 overflow-hidden rounded-[2rem] border border-white/15 bg-white/[0.05] px-5 py-10 shadow-2xl backdrop-blur-xl sm:px-10 sm:py-14">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-56 w-72 -translate-x-1/2 rounded-full bg-blue-500/15 blur-3xl" />
      <div className="relative">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-300/30 bg-blue-500/15 text-blue-100"><Video size={30} aria-hidden /></div>
        <p role="status" className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-gold-soft">{open ? "Zoom joining is open" : meeting.status === "upcoming" ? "Upcoming service" : "See you at our next service"}</p>
        <h2 className="mt-3 font-headline text-3xl sm:text-5xl">{meeting.title}</h2>
        <dl className="mx-auto mt-8 grid max-w-2xl gap-4 text-left sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-black/15 p-5"><dt className="flex items-center gap-2 text-sm text-white/65"><CalendarDays size={17} aria-hidden />Service begins</dt><dd className="mt-3 font-semibold leading-relaxed">{start ? <time dateTime={start}>{scheduleLabel(start)}</time> : "The next date will be announced here."}</dd></div>
          <div className="rounded-2xl border border-white/10 bg-black/15 p-5"><dt className="flex items-center gap-2 text-sm text-white/65"><Clock3 size={17} aria-hidden />{open ? "Zoom access" : "Planned Zoom opening"}</dt><dd className="mt-3 font-semibold leading-relaxed">{open ? "You can join now." : opening ? <time dateTime={opening}>{scheduleLabel(opening)}</time> : "Our host will announce the opening time."}</dd></div>
        </dl>
        {open ? <a href="/live/join" target="_blank" rel="noopener noreferrer" className={buttonClass("zoom","lg","mt-8")}><Video size={18} aria-hidden />Join live on Zoom<span className="sr-only"> (opens in a new tab)</span></a> : <p className="mx-auto mt-7 max-w-lg text-sm leading-relaxed text-white/70">Our host opens joining when the room is ready. Stay on this page—the join button will appear automatically when access opens.</p>}
        <p className="mt-5 flex items-center justify-center gap-2 text-sm text-white/60"><Heart size={15} aria-hidden />We look forward to welcoming you.</p>
      </div>
    </div>
    <div className="mt-8 rounded-2xl border border-white/10 bg-black/10 p-5 sm:p-7">
      <h2 className="font-headline text-2xl">Invite someone to join you</h2>
      <p className="mt-2 text-sm text-white/65">Share this welcome page. They’ll see the latest service details and the join button when it opens.</p>
      <ShareButtons tone="dark" className="mt-5 justify-center" url={`${SITE_URL}/live`} title={`Join us for ${meeting.title} · Heartbeat of God`} text={start ? `Service: ${scheduleLabel(start)}` : "You are welcome to worship with us."} />
    </div>
    <p className="mt-7 text-sm text-white/55">Zoom may open its app or offer a browser option. All times above are West Africa Time.</p>
    <a href="/watch" className="mt-6 inline-block min-h-11 py-3 text-gold-soft underline">Watch HBG recordings</a>
  </section>;
}
