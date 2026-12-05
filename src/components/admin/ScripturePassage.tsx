"use client";
import { useRef } from "react";
import { BookOpen, X } from "lucide-react";
export default function ScripturePassage({ reference, version, text }: { reference: string; version: string; text: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" onClick={() => dialog.current?.showModal()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-4 py-2 text-left font-semibold text-purple-900 print:hidden"><BookOpen size={17} aria-hidden />Read {reference}<span className="text-xs font-normal">{version}</span></button>
    <blockquote className="hidden border-l-4 border-purple-300 pl-4 print:block"><p>{text}</p><cite>{reference} · {version}</cite></blockquote>
    <dialog ref={dialog} aria-label={`${reference} · ${version}`} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }} className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-purple-200 bg-white p-6 text-slate-950 shadow-2xl backdrop:bg-black/60 print:hidden">
      <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-purple-700">Scripture · {version}</p><h3 className="mt-2 text-2xl font-semibold">{reference}</h3></div><button type="button" autoFocus onClick={() => dialog.current?.close()} aria-label="Close Scripture" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border"><X size={20} /></button></div>
      <p className="mt-6 whitespace-pre-line text-lg leading-9">{text}</p>
      <p className="mt-6 text-sm text-slate-500">From this lesson’s saved Scripture passage.</p>
    </dialog>
  </>;
}
