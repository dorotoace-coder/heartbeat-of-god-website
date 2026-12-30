import Image from "next/image";
import { ArrowUpRight, CalendarClock, CirclePlay } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ZoomJoinButton from "@/components/site/ZoomJoinButton";
import { buttonClass } from "@/components/ui/Button";
import VlogSection from "@/components/VlogSection";
import { SERVICE_TIMES, SOCIALS } from "@/lib/site";

export const revalidate = 3600;

function formatStart(start: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(start);
}

export default function WatchPage() {
  const title = process.env.HBG_BROADCAST_TITLE?.trim();
  const startValue = process.env.HBG_BROADCAST_START;
  const start = startValue && /(?:Z|[+-]\d{2}:\d{2})$/.test(startValue) ? new Date(startValue) : null;
  const scheduledStart = start && Number.isFinite(start.getTime()) ? start : null;
  const configuredVideoId = process.env.HBG_BROADCAST_YOUTUBE_ID || "";
  const videoId = /^[\w-]{11}$/.test(configuredVideoId) ? configuredVideoId : null;
  const state = process.env.HBG_BROADCAST_STATE;
  const playerId = state === "live" || state === "replay" ? videoId : null;
  const youtubeUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : SOCIALS.youtubeLive;

  return (
    <>
      <Navbar />
      <main id="main-content" className="bg-[#120c1b] px-5 pb-24 pt-28 text-white sm:px-8 lg:pt-32">
        <div className="mx-auto max-w-6xl">
          <section aria-labelledby="watch-title">
            <div className="mb-6 sm:mb-8">
              <p className="text-xs font-semibold uppercase tracking-[.22em] text-gold-soft">Heartbeat of God · HBG TV</p>
              <h1 id="watch-title" className="mt-2 font-headline text-5xl leading-none sm:text-7xl">Watch Live</h1>
            </div>
            <div className="grid overflow-hidden rounded-3xl border border-white/15 bg-[#21162d] lg:grid-cols-[3fr_2fr]">
              <div className="relative aspect-video bg-[#170e23]">
                {playerId ? (
                  <iframe
                    className="absolute inset-0 size-full"
                    src={`https://www.youtube-nocookie.com/embed/${playerId}`}
                    title={title ? `${title} video` : "Heartbeat of God broadcast"}
                    allow="encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : (
                  <Image
                    src="/images/watch-live-waiting.webp"
                    alt=""
                    fill
                    preload
                    sizes="(min-width: 1024px) 60vw, 100vw"
                    className="object-cover"
                  />
                )}
              </div>
              <div className="flex flex-col justify-center p-6 sm:p-9">
                <p className="flex items-center gap-2 text-sm font-medium text-gold-soft">
                  <span className="size-2 rounded-full bg-gold" aria-hidden />
                  {playerId ? (state === "replay" ? "Replay available" : "Broadcast open") : (scheduledStart ? "Upcoming broadcast" : "Online services")}
                </p>
                <h2 className="mt-3 font-headline text-3xl leading-tight sm:text-4xl">{title || "You’re welcome here"}</h2>
                {scheduledStart ? (
                  <div className="mt-4 space-y-1 text-sm leading-relaxed text-white/80">
                    <p><time dateTime={scheduledStart.toISOString()}>{formatStart(scheduledStart, "Africa/Lagos")}</time> WAT · Nigeria</p>
                    <p><time dateTime={scheduledStart.toISOString()}>{formatStart(scheduledStart, "America/Winnipeg")}</time> · Winnipeg</p>
                  </div>
                ) : (
                  <p className="mt-4 text-sm leading-relaxed text-white/80">Join us Sundays at 9 AM and Wednesdays at 6 PM, Nigeria time.</p>
                )}
                {!playerId && scheduledStart && <p className="mt-4 text-sm text-white/75">Return here when the broadcast begins.</p>}
                <a href={youtubeUrl} className={buttonClass("gold", "lg", "mt-6 w-fit")}>
                  <CirclePlay size={18} aria-hidden />
                  {playerId && state === "replay" ? "Open replay on YouTube" : "Watch on YouTube"}
                </a>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
              <a href="https://www.facebook.com/hbGfint" className="inline-flex min-h-11 items-center gap-2 text-sm text-white/80 underline-offset-4 hover:underline">
                Watch on Facebook <ArrowUpRight size={15} aria-hidden />
              </a>
              <ZoomJoinButton />
            </div>
          </section>

          <VlogSection />

          <section aria-labelledby="times-title" className="mt-16 border-t border-white/15 pt-8">
            <h2 id="times-title" className="mb-5 flex items-center gap-2 font-headline text-2xl">
              <CalendarClock size={18} aria-hidden /> Service times
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {SERVICE_TIMES.map((service) => (
                <li key={service.name}>
                  <p className="font-medium">{service.name}</p>
                  <p className="mt-1 text-sm text-white/75">{service.day} · {service.time} WAT</p>
                  <p className="mt-1 text-sm text-white/65">{service.note}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
