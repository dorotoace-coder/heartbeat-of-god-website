"use client";

import Image from "next/image";
import { CirclePlay } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/Button";
import { SOCIALS } from "@/lib/site";
import type { BroadcastState } from "@/lib/watch-broadcast";

export type WatchProgram = {
  title: string;
  videoId: string | null;
  start: { iso: string; nigeria: string; winnipeg: string } | null;
};

type Props = {
  current: WatchProgram;
  next: WatchProgram | null;
  initialState: BroadcastState;
};

export default function WatchBroadcast({ current, next, initialState }: Props) {
  const [selection, setSelection] = useState({ videoId: current.videoId, state: initialState });
  const promoted = next !== null && selection.videoId === next.videoId;
  const active = promoted ? next : current;
  const { state } = selection;

  useEffect(() => {
    if (!current.videoId || ((promoted || !next) && state !== "waiting")) return;

    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (document.visibilityState !== "visible" || pending || controller.signal.aborted) return;
      pending = true;
      try {
        const response = await fetch("/api/watch-status", { signal: controller.signal });
        if (!response.ok) return;
        const status = await response.json();
        if (controller.signal.aborted || !status) return;

        if (!promoted && next && status.videoId === next.videoId) {
          const nextState = status.state === "live" || status.state === "replay" ? status.state : "waiting";
          setSelection({ videoId: next.videoId, state: nextState });
        } else if (status.videoId === active.videoId && (status.state === "live" || status.state === "replay") &&
          status.state !== state) {
          setSelection({ videoId: active.videoId, state: status.state });
        }
      } catch {
        // Keep the waiting screen and retry on the next check.
      } finally {
        pending = false;
      }
    }

    void check();
    const interval = window.setInterval(check, 20000);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active.videoId, current.videoId, next, promoted, state]);

  const { videoId, title, start } = active;
  const playerId = state === "waiting" ? null : videoId;
  const youtubeUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : SOCIALS.youtubeLive;
  return (
    <div className="grid overflow-hidden rounded-3xl border border-white/15 bg-[#21162d] lg:grid-cols-[3fr_2fr]">
      <div className="relative aspect-video bg-[#170e23]">
        {playerId ? (
          <iframe
            className="absolute inset-0 size-full"
            src={`https://www.youtube-nocookie.com/embed/${playerId}`}
            title={`${title} video`}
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
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-gold-soft">
          <span className="size-2 rounded-full bg-gold" aria-hidden />
          {playerId ? (state === "replay" ? "Replay available" : "Broadcast open") : (start ? "Upcoming broadcast" : "Online services")}
        </p>
        <h2 className="mt-3 font-headline text-3xl leading-tight sm:text-4xl">{title}</h2>
        {start ? (
          <div className="mt-4 space-y-1 text-sm leading-relaxed text-white/80">
            <p><time dateTime={start.iso}>{start.nigeria}</time> WAT · Nigeria</p>
            <p><time dateTime={start.iso}>{start.winnipeg}</time> · Winnipeg</p>
          </div>
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-white/80">Join us Sundays at 9 AM and Wednesdays at 6 PM, Nigeria time.</p>
        )}
        {state === "waiting" && videoId && <p className="mt-4 text-sm text-white/75">The player will appear here when the broadcast begins.</p>}
        <a href={youtubeUrl} className={buttonClass("gold", "lg", "mt-6 w-fit")}>
          <CirclePlay size={18} aria-hidden />
          {state === "replay" ? "Open replay on YouTube" : "Watch on YouTube"}
        </a>
      </div>
    </div>
  );
}
