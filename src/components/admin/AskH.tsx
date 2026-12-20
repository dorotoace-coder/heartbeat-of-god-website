"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pageHelp } from "@/lib/help/context";
import HWalkthrough, { departmentFor, visibleSteps } from "./HWalkthrough";
import Practice from "./Practice";
import { assistance, type HelpReason } from "@/lib/help/proactive";
import { helpAnswer, signInGuide } from "@/lib/help/self-service";
import { useGuides } from "@/lib/help/useGuides";

function HelpPanel({ topic, publicOnly, close, walk, resume, point, initial = "" }: { topic?: string; publicOnly: boolean; close: () => void; walk?: () => void; resume: HTMLElement | null; point?: (target: HTMLElement) => void; initial?: string }) {
  const { guides, state, retry } = useGuides(!publicOnly);
  const [question, setQuestion] = useState(initial);
  const [asked, setAsked] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Keep the virtual keyboard out of the way of tutorials until a worker taps the field.
    if (!window.matchMedia("(pointer: coarse)").matches) input.current?.focus();
  }, []);
  const available = publicOnly ? [signInGuide] : guides;
  const current = available.find(g => g.id === topic);
  const [steps, setSteps] = useState(() => point ? visibleSteps() : []);
  useEffect(() => {
    const root = point && document.querySelector(".pulse-workspace");
    if (!root) return;
    function refresh() {
      const next = visibleSteps();
      setSteps(previous => previous.length === next.length && previous.every((el, i) => el === next[i]) ? previous : next);
    }
    const observer = new MutationObserver(refresh);
    observer.observe(root, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["open", "hidden", "inert", "aria-hidden", "class", "data-h-task"] });
    window.addEventListener("resize", refresh);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
    };
  }, [point]);
  const first = steps.find(step => departmentFor(step));
  const department = departmentFor(first);
  const paused = first && resume && steps.includes(resume) && departmentFor(resume) === department;
  const { suggestions, match } = pageHelp(steps.map(el => el.dataset.hTask ?? ""), asked);
  const target = match && steps.find(el => el.dataset.hTask === match.key);
  function ask(value: string) {
    setSteps(point ? visibleSteps() : []);
    setQuestion(value);
    setAsked(value);
  }
  function showTarget() {
    if (!target || !point) return;
    if (visibleSteps().includes(target) && target.dataset.hTask === match?.key) point(target);
    else ask(asked);
  }
  const result = target ? { guide: null, answer: match?.answer ?? target.dataset.hStep }
    : topic==="care" && /care|counsel|request|invitation/i.test(asked)
    ? {guide:null,answer:"To request a conversation, choose your care lane and a safe reply method. Keep private details out of the initial request. If you already received an invitation, use Have an invitation? on this page."}
    : helpAnswer(asked, available, topic);
  return <section id="ask-h-panel" aria-label="Ask Wordie" onKeyDown={e => { if(e.key==="Escape" && !(e.target as Element).closest("dialog")) close(); }}
    className="mb-2 max-h-[65dvh] w-[min(22rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-pulse-100 bg-white/95 p-5 backdrop-blur-xl text-left text-slate-950 shadow-xl">
    <header className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-xl font-semibold"><span aria-hidden className="wordie-avatar wordie-welcome" />Ask Wordie</h2>
      <button type="button" onClick={close} className="min-h-11 px-2 underline">Close</button></header>
    {first && point ? <div className="mb-3">
      <button type="button" className="min-h-11 rounded-xl bg-pulse-100 px-4 font-semibold" onClick={() => point(paused ? resume : first)}>
        {paused ? "Resume" : "Start"} {department} tutorial
      </button>
      {department && <Practice key={department} department={department} />}
      <p className="mt-1 text-sm">Use Next to look around. You don’t need to enter or save anything.</p>
    </div> : walk && <button type="button" onClick={walk} className="mb-3 min-h-11 rounded-xl bg-pulse-100 px-4 font-semibold">Show me around this page</button>}
    <p className="text-sm">What do you want to do? Leave out names and phone numbers.</p>
    <form onSubmit={e => { e.preventDefault(); ask(question); }} className="my-3 flex gap-2">
      <input ref={input} aria-label="Your question for Wordie" required maxLength={240} value={question} onChange={e => setQuestion(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 text-base" />
      <button className="rounded-lg bg-pulse-950 px-3 text-white">Ask</button>
    </form>
    <div className="flex flex-wrap gap-2 text-sm">{(publicOnly ? ["Reset my password"] : suggestions.length ? suggestions : ["My save didn’t work",topic==="care" ? "How do I request care?" : current ? "How do I use "+current.title+"?" : "Reset my password"]).map(q =>
      <button type="button" key={q} className="min-h-11 rounded-lg bg-pulse-50 px-3" onClick={() => {ask(q);}}>{q}</button>)}</div>
    {!publicOnly && state==="error" && <p role="status">Your guides could not load. <button type="button" onClick={retry} className="underline">Try again</button></p>}
    <div role="status" className="mt-3 text-sm leading-6">{result && <><p>{result.answer}</p>
      {target && <button type="button" onClick={showTarget} className="min-h-11 font-semibold text-pulse-900 underline">Show me where</button>}
      {result.guide && !publicOnly && <a className="underline" href={"/admin?view=help&guide="+encodeURIComponent(result.guide.id)}>Open {result.guide.title}</a>}</>}</div>
  </section>;
}

const tourPrompts: Record<string,string> = {
  treasury: "Would you like a tour of collections and deposits?",
  attendance: "Would you like a tour of service attendance?",
  media: "Would you like a tour of Media?",
  pastorate: "Would you like help preparing for service?",
  followup: "Would you like a tour of Follow-up?",
  evangelism: "Would you like help recording an outreach visit?",
  school: "Would you like a Foundation School tour?",
  training: "Would you like help finding your lessons?",
  leadership: "Would you like help assigning a role?",
  preparation: "Would you like a tour of service preparation?",
  "next-action": "Would you like help checking your next task?",
};

export default function AskH({ topic, publicOnly = false, launcher = true }: { topic?: string; publicOnly?: boolean; launcher?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => setSlot(publicOnly ? document.getElementById("h-signin-assistance") : null), 0); return () => clearTimeout(timer); }, [publicOnly]);
  const [nudge, setNudge] = useState<HelpReason | null>(null);
  const [initial, setInitial] = useState("");
  const [offerTour,setOfferTour] = useState(false);
  const offered = useRef(new Set<string>());
  useEffect(() => {
    const offer = (event: Event) => {
      const reason = (event as CustomEvent).detail;
      if (typeof reason !== "string" || !Object.hasOwn(assistance, reason) || (publicOnly && reason !== "signin")) return;
      const key = `pulse-help:${topic ?? "public"}:${reason}`;
      if (offered.current.has(key)) return;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* Still work when storage is unavailable. */ }
      offered.current.add(key);
      setOfferTour(false);
      setNudge(reason as HelpReason);
    };
    window.addEventListener("pulse-help", offer);
    return () => window.removeEventListener("pulse-help", offer);
  }, [topic, publicOnly]);
  const [tour,setTour] = useState<HTMLElement | null>(null);
  const [resume,setResume] = useState<HTMLElement | null>(null);
  const [available,setAvailable] = useState(false);
  useEffect(() => {
    if (publicOnly || !launcher) return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("guidance");
    if (requested && params.get("view") === topic && topic !== "training") {
      // Department controls may arrive after the workspace access checks.
      const root = document.querySelector(".pulse-workspace");
      if (!root) return;
      const observer = new MutationObserver(findTarget);
      function findTarget() {
        const target = visibleSteps().find(el => departmentFor(el) === requested);
        if (!target) return;
        observer.disconnect();
        setTour(target);
      }
      observer.observe(root, { subtree: true, childList: true, attributes: true });
      const frame = requestAnimationFrame(findTarget);
      const timeout = window.setTimeout(() => observer.disconnect(), 15000);
      return () => { observer.disconnect(); cancelAnimationFrame(frame); clearTimeout(timeout); };
    }
    if (requested && topic === "training") return;
    // Getting started already welcomes people here. Keep the tour on demand.
    if (topic === "overview" || topic === "member") return;
    const timer = window.setTimeout(() => {
      if (document.querySelector("dialog[open]")) return;
      const steps = visibleSteps();
      if (steps.length < 2) return;
      const departments: Record<string, string> = {
        media: "Media", attendance: "Attendance", treasury: "Treasury", school: "Foundation School",
        pastorate: "Pastorate", followup: "Follow-up", evangelism: "Evangelism",
      };
      if (topic && departments[topic] && !steps.some(step => departmentFor(step) === departments[topic])) return;
      const key = "pulse-welcome-tour:" + topic;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key,"1");
        setOfferTour(true);
      } catch { /* Ask Wordie remains available without storage. */ }
    }, 900);
    const cancel = () => window.clearTimeout(timer);
    window.addEventListener("pointerdown",cancel,{once:true});
    window.addEventListener("keydown",cancel,{once:true});
    return () => {
      cancel();
      window.removeEventListener("pointerdown",cancel);
      window.removeEventListener("keydown",cancel);
    };
  }, [topic, publicOnly, launcher]);
  function begin(target?: HTMLElement) {
    setNudge(null);
    setOfferTour(false);
    setOpen(false);
    const steps = visibleSteps();
    const first = steps.find(step => departmentFor(step)) ?? steps[0];
    setTour(target && !steps.includes(target) ? null : target ?? first ?? null);
  }
  function stop(step?: HTMLElement) {
    setResume(departmentFor(step) && step ? step : null);
    setTour(null);
    requestAnimationFrame(() => button.current?.focus({preventScroll:true}));
  }
  if (tour) return <HWalkthrough start={tour} close={stop} />;
  const invitation = nudge && !open ? <div role="status" className="mb-2 w-full max-w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-pulse-200 bg-white p-4 text-sm text-slate-950 shadow-lg">
      <p>{assistance[nudge].prompt}</p>
      <div className="mt-2 flex gap-4"><button type="button" className="min-h-11 font-semibold underline" onClick={() => { setInitial(assistance[nudge].question); setOpen(true); setNudge(null); }}>Guide me</button>
      <button type="button" className="min-h-11 underline" onClick={() => setNudge(null)}>Not now</button></div>
    </div> : null;
  return <aside className="fixed bottom-3 right-3 z-40 flex flex-col items-end print:hidden">
    {offerTour && !open && !nudge && <div className="mb-2 max-w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-pulse-200 bg-white p-3 text-sm text-pulse-950 shadow-lg">
      <p className="mb-1 font-semibold">Welcome! I’m Wordie.</p>
      <p>{tourPrompts[topic ?? ""] ?? "Would you like a quick tour?"} You decide what to save.</p>
      <button type="button" onClick={() => begin()} className="min-h-11 px-3 font-semibold">Show me</button>
      <button type="button" onClick={()=>setOfferTour(false)} className="min-h-11 px-3 underline">Maybe later</button>
    </div>}
    {slot ? createPortal(invitation, slot) : invitation}
    {open && <HelpPanel resume={resume} point={publicOnly ? undefined : begin} walk={available ? () => begin() : undefined} initial={initial} topic={topic} publicOnly={publicOnly} close={() => {setOpen(false);button.current?.focus();}} />}
    {launcher && <button ref={button} type="button" aria-expanded={open} aria-controls={open ? "ask-h-panel" : undefined}
      onClick={() => {setInitial("");setNudge(null);setAvailable(!publicOnly && visibleSteps().length > 1);setOfferTour(false);setOpen(!open);}} className="h-helper min-h-11 rounded-full pl-1 pr-4 text-sm font-semibold text-white"><span aria-hidden className="wordie-avatar" /><span>Ask Wordie</span></button>}
  </aside>;
}
