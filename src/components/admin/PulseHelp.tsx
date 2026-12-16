"use client";

import PulseHint from "./PulseHint";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useGuides } from "@/lib/help/useGuides";

const action = "inline-flex min-h-11 items-center rounded-lg border border-pulse-200 bg-white px-4 font-semibold text-pulse-950";
const files = ["pulse-os-overview.png","pulse-os-overview.pdf","pulse-os-team-guide.pdf","pulse-os-tutorial-source.txt"];

function Clip({ id, title }: { id: string; title: string }) {
  const [attempt, setAttempt] = useState(0);
  const [urls, setUrls] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!attempt) return;
    let current = true;
    const objectUrls: string[] = [];
    async function load() {
      try {
        const responses = await Promise.all(["mp4","vtt"].map(ext => supabase.storage.from("pulse-help").download(id+"/clip."+ext)));
        if (!current) return;
        for (const response of responses) {
          if (response.error || !response.data) throw Error();
          objectUrls.push(URL.createObjectURL(response.data));
        }
        setUrls(objectUrls);
      } catch { if (current) setFailed(true); }
    }
    void load();
    return () => { current=false; objectUrls.forEach(url => URL.revokeObjectURL(url)); };
  }, [attempt,id]);
  if (urls.length === 2) return <video aria-label={title} controls playsInline preload="none" className="my-3 w-full rounded-xl" src={urls[0]}>
    <track kind="captions" src={urls[1]} srcLang="en" label="English" default /></video>;
  return <button type="button" className={action} disabled={attempt>0 && !failed} onClick={() => { setFailed(false); setAttempt(n=>n+1); }}>
    {failed ? "Retry video" : attempt ? "Loading video…" : "Watch short video"}</button>;
}

function Downloads() {
  const [notice,setNotice] = useState("");
  async function download(file: string) {
    try {
      const { data, error } = await supabase.storage.from("pulse-help").download("all-guides/"+file);
      if (!data || error) throw Error();
      const url=URL.createObjectURL(data);
      const a=document.createElement("a"); a.href=url; a.download=file; a.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setNotice("Download started.");
    } catch { setNotice("Download unavailable. Check your connection and access, then try again."); }
  }
  return <details className="rounded-xl border bg-white p-4 print:hidden"><summary>Team teaching resources</summary>
    <div className="mt-3 flex flex-wrap gap-2">{files.map((file,i)=><button className={action} key={file} type="button" onClick={()=>void download(file)}>{["Overview image","Overview PDF","Team guide PDF","Video scripts"][i]}</button>)}</div><p role="status">{notice}</p></details>;
}

export default function PulseHelp({ workspace }: { workspace?: string | null }) {
  const initial = useSearchParams().get("guide");
  const { guides,state,retry } = useGuides();
  const topics = guides.filter(g => g.id!=="all-guides");
  const [choice,setChoice] = useState("");
  const guide = topics.find(g=>g.id===(choice || initial || workspace)) ?? topics[0];
  return <section className="pulse-help mx-auto max-w-3xl space-y-5 text-pulse-900">
    <div className="flex min-w-0 items-center gap-1">
      <h1 className="font-serif text-3xl">Help</h1>
      <PulseHint label="Help">Choose a topic, follow the steps and check the result. Open Something went wrong if you get stuck.</PulseHint>
    </div>
    <label className="block font-semibold print:hidden">What would you like to do?
      <select data-h-step="Choose a task to see steps and how to check your result." value={guide.id} onChange={e => setChoice(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border bg-white p-3">
        {topics.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select></label>
    {initial && !choice && state==="ready" && !topics.some(g=>g.id===initial) && <p role="status">That guide is unavailable to this account. Choose one of your guides above.</p>}
    {state==="error" && <p role="alert">Your department guides could not load. <button className="underline" onClick={retry}>Try again</button></p>}
    {state==="loading" && <p role="status">Loading your guides…</p>}
    <article key={guide.id} className="space-y-4 rounded-2xl border bg-white p-6">
      <h2 className="font-serif text-2xl">{guide.title}</h2><p>{guide.where}</p>
      <ol className="list-decimal space-y-2 pl-6">{guide.steps.map(step=><li key={step}>{step}</li>)}</ol>
      <p><strong>Check your result. </strong>{guide.confirmation}</p>
      <details><summary className="min-h-11 cursor-pointer font-semibold">Something went wrong?</summary><p>{guide.recovery}</p></details>
      {guide.narration && <div><Clip id={guide.id} title={guide.title} /><details><summary className="min-h-11 cursor-pointer">Read the video transcript</summary><p>{guide.narration}</p></details></div>}
      <button type="button" className={action+" print:hidden"} onClick={()=>window.print()}>Print this guide</button>
    </article>
    {guides.some(g=>g.id==="all-guides") && <Downloads />}
    <Link className="underline print:hidden" href="/admin?view=training">Open my training</Link>
  </section>;
}
