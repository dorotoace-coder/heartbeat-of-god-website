"use client";
import Link from "next/link";
import type { EventRow } from "@/lib/data";
import { eventPhase, registrationOpen, safeEventLink } from "@/lib/events/lifecycle";
import { usePublicEvents } from "@/lib/events/usePublicEvents";
import { useClock } from "@/lib/events/useClock";
import { formatEventDate } from "@/lib/format";
import Image from "next/image";
import { CalendarDays, MapPin, Sparkles, User, ArrowUpRight } from "lucide-react";
import { currentEvent, hasEnded } from "@/config/currentEvent";
import { buttonClass } from "@/components/ui/Button";
import Reveal from "@/components/ui/Reveal";

/** The ministry's current headline programme — content from src/config/currentEvent.ts */
export default function FeaturedEvent({ headingLevel = "h2", events = [], archive = false }: { headingLevel?: "h1" | "h2"; events?: EventRow[]; archive?: boolean }) {
  const now = useClock();
  const ended = hasEnded(now);
  const liveEvents = usePublicEvents(events);
  const eligible = liveEvents.filter(event => ["upcoming", "live"].includes(eventPhase(event, now)));
  const next = eligible.find(event => event.is_highlighted) ?? eligible[0];
  const nextLink = next && registrationOpen(next, now) ? safeEventLink(next.registration_link) : null;
  if (next) return <article className="rounded-3xl border border-white/15 bg-plum p-8 text-white sm:p-12">
    <p className="text-sm font-semibold text-gold">{eventPhase(next, now) === "live" ? "Happening now" : "Next gathering"}</p>
    <h2 className="mt-3 font-headline text-4xl">{next.name}</h2>
    <p className="mt-4">{next.description}</p>
    <p className="mt-4 text-white/75">{formatEventDate(next.event_date).full} · {formatEventDate(next.event_date).time}</p>
    {next.location && <p className="mt-2 text-white/75">{next.location}</p>}
    {nextLink && <a className={buttonClass("gold") + " mt-6"} href={nextLink} target="_blank" rel="noopener noreferrer">Register<span className="sr-only"> for {next.name} (opens in a new tab)</span></a>}
  </article>;
  if (ended) return <article className="rounded-3xl border border-white/15 bg-plum p-8 text-white">
    <h2 className="font-headline text-3xl">{archive ? "Past gathering" : "Gather with us"}</h2>
    <p className="mt-3 text-white/75">{archive ? `${currentEvent.name} — ${currentEvent.subtitle} took place on ${currentEvent.dateLabel}. Registration is closed.` : "Join our weekly services. New special gatherings will appear here when their dates are confirmed."}</p>
    <Link href={archive ? "/media" : "/programs"} className="mt-5 inline-flex min-h-11 items-center font-semibold text-gold underline">{archive ? "Explore ministry recordings" : "View our ministry rhythm"}</Link>
  </article>;
  const H = headingLevel;
  const meta = [
    { Icon: CalendarDays, text: currentEvent.dateLabel },
    { Icon: MapPin, text: currentEvent.venue },
    { Icon: Sparkles, text: currentEvent.admission },
    { Icon: User, text: currentEvent.host },
  ];

  return (
    <Reveal>
      <article className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-plum via-ink to-plum text-white shadow-[0_40px_100px_-40px_rgba(14,7,22,0.9)]">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-gold/15 blur-[100px]" />
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          {currentEvent.flyer && (
            <div className="relative aspect-[4/5] md:aspect-auto md:min-h-[520px]">
              <Image
                src={currentEvent.flyer}
                alt={`${currentEvent.name} — ${currentEvent.subtitle} flyer`}
                fill
                sizes="(min-width: 768px) 45vw, 100vw"
                className="object-cover object-top"
              />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-ink/40" />
            </div>
          )}
          <div className="relative flex flex-col justify-center p-8 sm:p-10 md:p-14">
            <div className="mb-6 flex flex-wrap items-center gap-3">
              <span className="text-[0.72rem] font-bold uppercase tracking-[0.24em] text-gold">{ended ? "Recently" : currentEvent.kicker}</span>
              {!ended && (
                <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[0.68rem] font-bold uppercase tracking-wider text-gold-soft">
                  {currentEvent.badge}
                </span>
              )}
            </div>
            <H className="font-headline text-5xl font-light leading-none tracking-tight md:text-6xl">
              {currentEvent.name}
              <span className="mt-2 block italic text-gold-soft">{currentEvent.subtitle}</span>
            </H>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/75">{currentEvent.cardBlurb}</p>
            <p className="mt-4 font-headline text-lg italic text-white/60">{currentEvent.scripture}</p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {meta.map(({ Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-sm text-white/80">
                  <Icon size={17} className="shrink-0 text-gold" aria-hidden /> {text}
                </li>
              ))}
            </ul>
            {!ended && (
              <div className="mt-10 flex flex-wrap gap-3">
                <a href={currentEvent.registerUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("gold")}>
                  {currentEvent.registerLabel} <ArrowUpRight size={17} aria-hidden />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {currentEvent.learnMoreUrl && (
                  <a href={currentEvent.learnMoreUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("ghost-light")}>
                    Learn More<span className="sr-only"> about {currentEvent.name} (opens in a new tab)</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </article>
    </Reveal>
  );
}
