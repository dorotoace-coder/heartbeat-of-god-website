"use client";
import PulseHint from "./PulseHint";
import { workspaceBrand } from "@/lib/workspace-brand";

import MyNextAction from "./MyNextAction";
import MinistryLogo from "@/components/ui/MinistryLogo";

import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { BookOpen, Compass, Heart, ArrowUpRight, Users } from "lucide-react";

const destinations = [
  {title:"My service duties",description:"See when you serve and what to do.",href:"/admin?view=preparation",icon:ArrowUpRight},
  { title: "My pastoral role", description: "Open your pastoral role and service guide.", href: "/admin?view=pastorate", icon: BookOpen },
  { title: "My profile", description: "Update your contact details and email choices.", href: "/admin?view=profile", icon: Users },
  { title: "Help", description: "Short guides and videos.", href: "/admin?view=help", icon: Compass },
  { title: "My training", description: "See your lessons.", href: "/admin?view=training", icon: BookOpen },
  { title: "My partnerships", description: "Your commitments and giving history.", href: "/partnership", icon: Heart },
  { title: "Find a place to serve", description: "See the departments and say where you would like to serve.", href: "/departments", icon: Users },
];

export default function MemberHome({ name, restricted, accessError, pastoralAssignment }: { name?: string; pastoralAssignment?: boolean; restricted?: boolean; accessError?: boolean }) {
  const firstName = name?.trim().split(/\s+/)[0];
  return <main id="main-content" className="min-h-screen bg-pulse-50 px-4 py-6 text-slate-950 sm:px-8 sm:py-10">
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4"><MinistryLogo /><div><p className="text-xs font-bold uppercase tracking-[0.22em] text-pulse-700">Heartbeat of God</p><p className="mt-1 text-base font-semibold text-pulse-950">{workspaceBrand.name}</p></div></div>
        <button type="button" onClick={async () => {
          await supabase.auth.signOut(); window.location.replace("/login");
        }} className="inline-flex min-h-11 items-center rounded-xl border border-white bg-white/80 px-5 text-sm font-semibold text-pulse-950 shadow-sm">Sign out</button>
      </header>
      {accessError ? <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">We couldn’t check your staff access. Refresh to try again.</p> : restricted ? <p role="status" className="rounded-2xl border border-pulse-100 bg-white p-4 text-sm text-pulse-950">You need permission to open that page. Ask your leader for help.</p> : null}
      <section aria-labelledby="welcome-heading" className="flex min-w-0 items-center gap-2">
        <h1 id="welcome-heading" className="break-words text-2xl font-semibold">Welcome{firstName && !firstName.includes("@") ? `, ${firstName}` : " home"}.</h1>
        <PulseHint label="Member home">Use My profile to check your details. Tap My training to see your lessons.</PulseHint>
      </section>
      <MyNextAction />
      <section aria-labelledby="next-step-heading">
        <div className="mb-5"><h2 id="next-step-heading" className="text-xl font-semibold text-pulse-950">What would you like to do?</h2></div>
        <ul className="divide-y divide-pulse-100 rounded-2xl bg-white">{destinations.filter(item => item.href !== "/admin?view=pastorate" || pastoralAssignment).map(({ title, description, href, icon: Icon }) =>
          <li key={href}><Link href={href} className="flex min-h-12 items-center gap-3 rounded-xl p-3 hover:bg-pulse-50 focus-visible:outline-2">
            <span aria-hidden="true" className="shrink-0 text-pulse-800"><Icon size={20} /></span>
            <span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-2 text-base font-semibold text-pulse-950">{title}<ArrowUpRight size={18} className="mt-1 shrink-0 text-pulse-500" aria-hidden="true" /></span><span className="block text-sm leading-6 text-slate-600">{description}</span></span>
          </Link></li>)}</ul>
      </section>
      <aside className="rounded-2xl border border-pulse-100 bg-white/70 p-5 text-sm leading-6 text-slate-600"><h2 className="font-semibold text-pulse-950">About access</h2><p className="mt-2">Your leader gives you access to your department and lessons. Ask them for help if anything is missing.</p></aside>
      <footer className="pb-3 text-sm text-slate-500"><Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">Visit the ministry website</Link></footer>
    </div>
  </main>;
}
