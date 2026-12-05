"use client";
// Magic UI (MIT), adapted to a native accessible modal with focus/Escape handling.
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Play, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useMotionAllowed } from "@/lib/useMotionAllowed";
export function HeroVideoDialog({ videoSrc, thumbnailSrc, thumbnailAlt = "Featured recording", className }: {
  videoSrc: string; thumbnailSrc: string; thumbnailAlt?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const allowed = useMotionAllowed();
  useEffect(() => { const element = dialog.current; if (open && element && !element.open) element.showModal(); if (!open && element?.open) element.close(); }, [open]);
  return <div className={cn("relative", className)}>
    <button type="button" onClick={() => setOpen(true)} aria-label={`Play featured recording: ${thumbnailAlt}`} className="group relative block aspect-video w-full overflow-hidden rounded-3xl bg-ink focus-visible:outline-4 focus-visible:outline-gold">
      <Image src={thumbnailSrc} alt="" fill sizes="(min-width: 768px) 60vw, 100vw" unoptimized={!thumbnailSrc.startsWith("/")} className="object-cover opacity-80 motion-safe:transition-opacity group-hover:opacity-100" />
      <span className="absolute inset-0 grid place-items-center"><span className="grid h-16 w-16 place-items-center rounded-full bg-gold text-ink shadow-lg"><Play fill="currentColor" aria-hidden /></span></span>
    </button>
    <dialog ref={dialog} aria-label={thumbnailAlt} onClose={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) { dialog.current?.close(); setOpen(false); } }} className="m-auto w-[min(960px,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-ink p-0 text-white backdrop:bg-ink/80">
      {open && <div className={allowed ? "motion-safe:animate-fade-up" : ""}>
        <div className="flex items-center justify-between gap-3 px-5 py-3"><p className="font-semibold">{thumbnailAlt}</p><button type="button" autoFocus aria-label="Close featured recording" onClick={() => { dialog.current?.close(); setOpen(false); }} className="min-h-11 min-w-11 rounded-full hover:bg-white/10"><X className="mx-auto" aria-hidden /></button></div>
        <iframe src={videoSrc} title={thumbnailAlt} className="aspect-video w-full" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      </div>}
    </dialog>
  </div>;
}
