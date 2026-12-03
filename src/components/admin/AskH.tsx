"use client";
import { useEffect, useRef, useState } from "react";
import { helpAnswer, signInGuide } from "@/lib/help/self-service";
import { useGuides } from "@/lib/help/useGuides";

function HelpPanel({ topic, publicOnly, close }: { topic?: string; publicOnly: boolean; close: () => void }) {
  const { guides, state, retry } = useGuides(!publicOnly);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const available = publicOnly ? [signInGuide] : guides;
  const current = available.find(g => g.id === topic);
  const result = topic==="care" && /care|counsel|request|invitation/i.test(asked)
    ? {guide:null,answer:"To request a conversation, choose your care lane and a safe reply method. Keep private details out of the initial request. If you already received an invitation, use Have an invitation? on this page."}
    : helpAnswer(asked, available, topic);
  return <section id="ask-h-panel" aria-label="Ask H" onKeyDown={e => { if(e.key==="Escape") close(); }}
    className="mb-2 max-h-[65dvh] w-[min(22rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-purple-100 bg-white p-5 text-left text-slate-950 shadow-xl">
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

export default function AskH({ topic, publicOnly = false }: { topic?: string; publicOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return <aside className="fixed bottom-3 right-3 z-40 flex flex-col items-end print:hidden">
    {open && <HelpPanel topic={topic} publicOnly={publicOnly} close={() => {setOpen(false);button.current?.focus();}} />}
    <button ref={button} type="button" aria-expanded={open} aria-controls={open ? "ask-h-panel" : undefined}
      onClick={() => setOpen(!open)} className={`h-helper min-h-11 rounded-full px-4 font-semibold text-white ${open ? "" : "h-helper-welcome"}`}><span aria-hidden="true" className="h-helper-orb">H</span><span>Ask H</span></button>
  </aside>;
}
