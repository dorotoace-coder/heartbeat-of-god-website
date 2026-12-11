"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import HBible from "./HBible";
import { assistance, type HelpReason } from "@/lib/help/proactive";
import { helpAnswer, signInGuide } from "@/lib/help/self-service";
import { useGuides } from "@/lib/help/useGuides";

function HelpPanel({ topic, publicOnly, close, initial = "" }: { topic?: string; publicOnly: boolean; close: () => void; initial?: string }) {
  const { guides, state, retry } = useGuides(!publicOnly);
  const [question, setQuestion] = useState(initial);
  const [asked, setAsked] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const available = publicOnly ? [signInGuide] : guides;
  const current = available.find(g => g.id === topic);
  const result = topic==="care" && /care|counsel|request|invitation/i.test(asked)
    ? {guide:null,answer:"To request a conversation, choose your care lane and a safe reply method. Keep private details out of the initial request. If you already received an invitation, use Have an invitation? on this page."}
    : helpAnswer(asked, available, topic);
  return <section id="ask-h-panel" aria-label="Ask H" onKeyDown={e => { if(e.key==="Escape") close(); }}
    className="mb-2 max-h-[65dvh] w-[min(22rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-purple-100 bg-white/95 p-5 backdrop-blur-xl text-left text-slate-950 shadow-xl">
    <header className="flex items-center justify-between"><h2 className="text-xl font-semibold">Ask H</h2>
      <button type="button" onClick={close} className="min-h-11 px-2 underline">Close</button></header>
    <p className="text-sm">What are you trying to do? Use a task name and leave out personal details.</p>
    <form onSubmit={e => { e.preventDefault(); setAsked(question); }} className="my-3 flex gap-2">
      <input ref={input} aria-label="Your question for H" required maxLength={240} value={question} onChange={e => setQuestion(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 text-base" />
      <button className="rounded-lg bg-purple-950 px-3 text-white">Ask</button>
    </form>
    <div className="flex flex-wrap gap-2 text-sm">{(publicOnly ? ["Reset my password"] : ["My save didn’t work",topic==="care" ? "How do I request care?" : current ? "How do I use "+current.title+"?" : "Reset my password"]).map(q =>
      <button type="button" key={q} className="min-h-11 rounded-lg bg-purple-50 px-3" onClick={() => {setQuestion(q);setAsked(q);}}>{q}</button>)}</div>
    {!publicOnly && state==="error" && <p role="status">Your guides could not load. <button type="button" onClick={retry} className="underline">Try again</button></p>}
    <div role="status" className="mt-3 text-sm leading-6">{result && <><p>{result.answer}</p>
      {result.guide && !publicOnly && <a className="underline" href={"/admin?view=help&guide="+encodeURIComponent(result.guide.id)}>Open {result.guide.title}</a>}</>}</div>
  </section>;
}

export default function AskH({ topic, publicOnly = false, launcher = true }: { topic?: string; publicOnly?: boolean; launcher?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => setSlot(publicOnly ? document.getElementById("h-signin-assistance") : null), 0); return () => clearTimeout(timer); }, [publicOnly]);
  const [nudge, setNudge] = useState<HelpReason | null>(null);
  const [initial, setInitial] = useState("");
  const offered = useRef(new Set<string>());
  useEffect(() => {
    const offer = (event: Event) => {
      const reason = (event as CustomEvent).detail;
      if (typeof reason !== "string" || !Object.hasOwn(assistance, reason) || (publicOnly && reason !== "signin")) return;
      const key = `pulse-help:${topic ?? "public"}:${reason}`;
      if (offered.current.has(key)) return;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* Still work when storage is unavailable. */ }
      offered.current.add(key);
      setNudge(reason as HelpReason);
    };
    window.addEventListener("pulse-help", offer);
    return () => window.removeEventListener("pulse-help", offer);
  }, [topic, publicOnly]);
  const invitation = nudge && !open ? <div role="status" className="mb-2 w-full max-w-[22rem] rounded-2xl border border-purple-200 bg-white p-4 text-sm text-slate-950 shadow-lg">
      <p>{assistance[nudge].prompt}</p>
      <div className="mt-2 flex gap-4"><button type="button" className="min-h-11 font-semibold underline" onClick={() => { setInitial(assistance[nudge].question); setOpen(true); setNudge(null); }}>Guide me</button>
      <button type="button" className="min-h-11 underline" onClick={() => setNudge(null)}>Not now</button></div>
    </div> : null;
  return <aside className="fixed bottom-3 right-3 z-40 flex flex-col items-end print:hidden">
    {slot ? createPortal(invitation, slot) : invitation}
    {open && <HelpPanel initial={initial} topic={topic} publicOnly={publicOnly} close={() => {setOpen(false);button.current?.focus();}} />}
    {launcher && <button ref={button} type="button" aria-expanded={open} aria-controls={open ? "ask-h-panel" : undefined}
      onClick={() => setOpen(!open)} className={`h-helper min-h-11 rounded-full px-4 font-semibold text-white ${open ? "" : "h-helper-welcome"}`}><HBible /><span>Ask H</span></button>}
  </aside>;
}
