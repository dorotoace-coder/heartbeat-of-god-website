"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronLeft, Play, X } from "lucide-react";
import styles from "./Wordie.module.css";

const preference = "hbg-wordie-welcome-v1";
const stops = [
  {
    target: "service-times",
    title: "Join us for worship",
    body: "Here are our regular service times in Lagos time (WAT). You can also worship with us online.",
    label: "Watch online",
    href: "/watch",
  },
  {
    target: "daily-reading",
    title: "Come, Listen, Take Heed",
    body: "We call it CLT. Read a passage, listen for what God is teaching you and choose one way to live it out today.",
  },
  {
    target: "pathways-title",
    title: "Find your place",
    body: "Explore the teams that serve our church. If you’re new, you’re welcome to visit before choosing a department.",
    label: "Explore teams",
    href: "/departments",
  },
];
const firstVisit = "/connect?type=First-Timer%20Card";
function remember(value: string) {
  try {
    localStorage.setItem(preference, value);
  } catch {
    /* The guide works without browser storage. */
  }
}

export default function Wordie({ reading }: { reading: string | null }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [mode, setMode] = useState<"hidden" | "hello" | "quiet">("hidden");
  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const inline = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const stop = stops[step];
  const readLabel = reading ? "Read today’s devotional" : "Explore Daily Word";
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(preference);
    } catch {}
    if (saved === "hide") return;
    const greet = !saved && !location.hash && scrollY < 100;
    const intro = setTimeout(() => {
      setSlot(document.getElementById("wordie-welcome"));
      const show = greet && scrollY < 100;
      setMode(show ? "hello" : "quiet");
      if (show) remember("seen");
    }, 0);
    const rest = setTimeout(
      () => setMode((m) => (m === "hello" ? "quiet" : m)),
      8900,
    );
    return () => {
      clearTimeout(intro);
      clearTimeout(rest);
    };
  }, []);
  useEffect(() => {
    if (!stop) return;
    const section = document.getElementById(stop.target);
    heading.current?.focus({ preventScroll: true });
    if (!section) return;
    section.classList.add(styles.current);
    window.scrollTo({
      top: window.scrollY + section.getBoundingClientRect().top - 120,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    return () => section.classList.remove(styles.current);
  }, [stop]);

  function open() {
    if (mode === "hello") {
      setMode("quiet");
      remember("seen");
    }
    dialog.current?.showModal();
    heading.current?.focus({ preventScroll: true });
  }
  function pause() {
    player.current?.pause();
    setPlaying(false);
    setFailed(false);
  }
  function tour(index: number) {
    pause();
    setStep(index);
    if (index < 0) heading.current?.focus({ preventScroll: true });
  }
  function close() {
    dialog.current?.close();
  }
  const launchLabel = mode === "hello" ? "Hi, I’m Wordie!" : "Meet Wordie";
  return (
    <>
      <button
        type="button"
        ref={inline}
        className="mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-plum underline underline-offset-4"
        aria-haspopup="dialog"
        onClick={open}
      >
        <span aria-hidden className={styles.mini} />
        Discover CLT with Wordie
      </button>
      {mode !== "hidden" &&
        slot &&
        createPortal(
          <aside className={styles.launcher} aria-label="Visitor guide">
            <button
              ref={trigger}
              type="button"
              className={styles.launch}
              onClick={open}
              aria-haspopup="dialog"
              aria-label="Meet Wordie"
            >
              <span
                aria-hidden
                className={mode === "hello" ? styles.wave : styles.still}
              />
              <span className={styles.greeting}>{launchLabel}</span>
            </button>
            {mode === "hello" && (
              <button
                type="button"
                className={styles.dismiss}
                aria-label="Dismiss greeting"
                onClick={() => {
                  setMode("quiet");
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                <X size={17} />
              </button>
            )}
          </aside>,
          slot,
        )}
      <dialog
        ref={dialog}
        className={styles.panel}
        data-tour={!!stop}
        aria-labelledby="wordie-heading"
        onClose={() => {
          pause();
          setStep(-1);
          if (!trigger.current) inline.current?.focus({ preventScroll: true });
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className={styles.inside}>
          <button
            type="button"
            onClick={close}
            className={styles.close}
            aria-label="Close Wordie"
          >
            <X size={20} />
          </button>
          <div className={styles.identity}>
            <span
              aria-hidden
              className={stop ? styles.point : styles.portrait}
            />
            <div>
              <p className={styles.kicker}>
                {stop
                  ? "WORDIE  ·  " + (step + 1) + " OF " + stops.length
                  : "HEARTBEAT OF GOD"}
              </p>
              <h2
                className="font-headline"
                ref={heading}
                tabIndex={-1}
                id="wordie-heading"
              >
                {stop?.title ?? "Welcome! I’m Wordie."}
              </h2>
            </div>
          </div>
          {stop ? (
            <>
              <p>{stop.body}</p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.back}
                  aria-label="Back"
                  onClick={() => tour(step - 1)}
                >
                  <ChevronLeft size={19} />
                </button>
                <a
                  href={stop.href ?? reading ?? "/daily-word"}
                  className={styles.link}
                >
                  {stop.label ?? readLabel}
                </a>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() =>
                    step === stops.length - 1 ? close() : tour(step + 1)
                  }
                >
                  {step === stops.length - 1 ? "Finish" : "Next"}
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                Let me show you around and introduce you to CLT, our daily
                devotional. <strong>Come, Listen, Take Heed.</strong>
              </p>
              {playing ? (
                <div className={styles.video}>
                  <video
                    ref={player}
                    aria-label="Wordie welcomes you and introduces CLT"
                    playsInline
                    controls
                    autoPlay
                    poster="/wordie/poster.jpg"
                    src="/wordie/welcome.mp4"
                    onError={() => setFailed(true)}
                  >
                    <track
                      kind="captions"
                      srcLang="en"
                      label="English"
                      src="/wordie/english.vtt"
                      default
                    />
                  </video>
                  {failed && (
                    <p role="alert">
                      The video couldn’t play. You can still take the tour or
                      read the welcome below.
                    </p>
                  )}
                  <details>
                    <summary className="min-h-11 cursor-pointer py-3">
                      Read the welcome
                    </summary>
                    Hey there! I’m Wordie! Welcome to Heartbeat of God! I’m so
                    glad you’re here. Have you discovered CLT? Come. Listen.
                    Take heed. It’s our daily devotional. We open God’s Word
                    together and find one way to live it out today. Come on!
                    Let’s read together!
                  </details>
                </div>
              ) : (
                <button
                  className={styles.watch}
                  type="button"
                  onClick={() => setPlaying(true)}
                >
                  <Play size={16} fill="currentColor" />
                  Watch my welcome <span>0:19</span>
                </button>
              )}
              <button
                type="button"
                className={styles.primary}
                onClick={() => tour(0)}
              >
                Show me around
                <ArrowRight size={17} />
              </button>
              <div className={styles.links}>
                <a className={styles.link} href={reading ?? "/daily-word"}>
                  {readLabel}
                </a>
                <a className={styles.link} href={firstVisit}>
                  Plan a visit
                </a>
              </div>
              <button
                type="button"
                className={styles.hide}
                onClick={() => {
                  remember("hide");
                  setMode("hidden");
                  close();
                }}
              >
                Hide Wordie on this device
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
