"use client";

import Image from "next/image";
import { CirclePlay } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/Button";
import type { BroadcastState } from "@/lib/watch-broadcast";

type Props = {
  title: string;
  videoId: string | null;
  initialState: BroadcastState;
  youtubeUrl: string;
  scheduled: boolean;
  children: ReactNode;
};

export default function WatchBroadcast({ title, videoId, initialState, youtubeUrl, scheduled, children }: Props) {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    if (!videoId || state !== "waiting") return;

    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (document.visibilityState !== "visible" || pending || controller.signal.aborted) return;
      pending = true;
      try {
        const response = await fetch("/api/watch-status", { signal: controller.signal });
        if (!response.ok) return;
        const status = await response.json();
        if (!controller.signal.aborted && status.videoId === videoId &&
          (status.state === "live" || status.state === "replay")) {
          setState(status.state);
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
  }, [videoId, state]);

  const playerId = state === "waiting" ? null : videoId;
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
          {playerId ? (state === "replay" ? "Replay available" : "Broadcast open") : (scheduled ? "Upcoming broadcast" : "Online services")}
        </p>
        <h2 className="mt-3 font-headline text-3xl leading-tight sm:text-4xl">{title}</h2>
        {children}
        {state === "waiting" && videoId && <p className="mt-4 text-sm text-white/75">The player will appear here when the broadcast begins.</p>}
        <a href={youtubeUrl} className={buttonClass("gold", "lg", "mt-6 w-fit")}>
          <CirclePlay size={18} aria-hidden />
          {state === "replay" ? "Open replay on YouTube" : "Watch on YouTube"}
        </a>
      </div>
    </div>
  );
}
