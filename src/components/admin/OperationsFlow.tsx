"use client";
import { useRef } from "react";
import { Mail, Inbox, ShieldCheck } from "lucide-react";
import { AnimatedBeam } from "@/components/magicui/animated-beam";
export default function OperationsFlow() {
  const container = useRef<HTMLDivElement>(null);
  const mail = useRef<HTMLDivElement>(null);
  const inbox = useRef<HTMLDivElement>(null);
  const care = useRef<HTMLDivElement>(null);
  return <section aria-labelledby="operations-flow-title" className="rounded-3xl border border-pulse-100 bg-white p-5 sm:p-7">
    <h2 id="operations-flow-title" className="font-serif text-2xl text-pulse-900">Communications and site care</h2>
    <p className="mt-2 text-sm text-slate-600">An overview of related operations, not live status or a delivery pipeline.</p>
    <div ref={container} className="relative mt-5 flex min-h-40 items-center justify-between gap-3 px-2 sm:px-8" aria-hidden>
      {[{ref:mail,Icon:Mail,label:"Mailer"},{ref:inbox,Icon:Inbox,label:"Inbox"},{ref:care,Icon:ShieldCheck,label:"Site care"}].map(({ref,Icon,label}) => <div key={label} ref={ref} className="relative z-10 flex w-20 flex-col items-center gap-2 rounded-2xl border border-pulse-100 bg-pulse-25 px-2 py-4 text-center text-xs font-semibold text-pulse-900"><Icon size={24}/>{label}</div>)}
      <AnimatedBeam containerRef={container} fromRef={mail} toRef={inbox} gradientStartColor="#e9b471" gradientStopColor="#7a62a2" pathColor="#c9badd" />
      <AnimatedBeam containerRef={container} fromRef={inbox} toRef={care} gradientStartColor="#7a62a2" gradientStopColor="#c9badd" pathColor="#c9badd" delay={0.6} />
    </div>
    <p className="sr-only">Mailer, inbox, and site-care operations.</p>
  </section>;
}
