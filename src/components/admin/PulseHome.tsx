"use client";
import PulseHint from "./PulseHint";
import { useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MinistryLogo from "@/components/ui/MinistryLogo";
import { useGuides } from "@/lib/help/useGuides";
import { firstNameOf, greetingFor, searchEntries, type MenuEntry } from "@/lib/pulse/menu";
import WorkerGuidance from "./WorkerGuidance";
import PulseMenu from "./PulseMenu";

type Result = { id: string; label: string; keywords: string; hint?: string; entry?: MenuEntry; href?: string };

/**
 * The calm Pulse OS home: a greeting, one search box and one Menu button.
 * Everything else stays behind the menu until the worker asks for it.
 */
export default function PulseHome({ name, entries, onAction, status }: {
  name: string;
  entries: MenuEntry[];
  onAction: (entry: MenuEntry) => void;
  status?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { guides } = useGuides();
  const ids = useId();
  const first = firstNameOf(name);
  const greeting = greetingFor(new Date().getHours());
  const member = entries.some(entry => entry.id === "member");
  const primary = entries.find(entry => entry.id === (member ? "profile" : "next-action"));
  const training = entries.find(entry => entry.id === "training");
  const sections: Result[] = entries.map(entry => ({ id: entry.id, label: entry.label, keywords: entry.keywords, entry }));
  const helpGuides: Result[] = guides.filter(guide => guide.id !== "all-guides").map(guide => ({
    id: "guide-" + guide.id, label: guide.title, keywords: [guide.summary, guide.where].join(" "), hint: "Help guide",
    href: "/admin?view=help&guide=" + encodeURIComponent(guide.id),
  }));
  const results = query.trim() ? [...searchEntries(sections, query), ...searchEntries(helpGuides, query)].slice(0, 6) : [];

  function choose(result: Result) {
    if (result.entry && (result.entry.action || !result.entry.href)) onAction(result.entry);
    else if (result.entry?.href ?? result.href) router.push((result.entry?.href ?? result.href) as string);
  }
  function closeMenu() {
    setMenuOpen(false);
    menuButton.current?.focus();
  }

  return <main id="main-content" className="min-h-dvh bg-white px-5 pb-16 pt-5 text-pulse-950 sm:px-8">
    <div className="mx-auto flex max-w-xl flex-col">
      <header className="flex items-center justify-between gap-4">
        <MinistryLogo />
        <div className="flex min-w-0 items-center gap-1">
          <button ref={menuButton} type="button" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}
            className="min-h-11 min-w-11 rounded-full border border-pulse-200 px-5 font-semibold text-pulse-950 underline-offset-4 hover:underline">Menu</button>
          <PulseHint label="Menu">Tap Menu to find your department, get help or sign out.</PulseHint>
        </div>
      </header>
      <div className="mt-[6dvh] flex items-center gap-3">
        <span aria-hidden className="wordie-avatar wordie-greeting" />
        <div className="min-w-0">
          <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{greeting}{first ? ", " + first : ""}</h1>
          <p className="mt-2 text-sm leading-6 text-pulse-900">I’m Wordie. {member ? "Start with your profile." : "Check your duties here."} Tap Menu for more.</p>
        </div>
      </div>
      {!query.trim() && !menuOpen && <nav aria-label="Quick links" className="mt-6 flex flex-wrap items-center gap-3">
        {primary?.href && <Link href={primary.href} className="inline-flex min-h-12 items-center rounded-xl bg-pulse-950 px-5 font-semibold text-white">{primary.label}</Link>}
        {training?.href && <Link href={training.href} className="inline-flex min-h-12 items-center rounded-xl border border-pulse-200 px-5 font-semibold">My training</Link>}
      </nav>}
      <form role="search" className="mt-5" onSubmit={event => { event.preventDefault(); if (results[0]) choose(results[0]); }}>
        <label htmlFor={ids + "-ask"} className="sr-only">What do you need?</label>
        <input id={ids + "-ask"} type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="What do you need?" autoComplete="off" enterKeyHint="go" maxLength={120}
          aria-describedby={ids + "-status"} aria-controls={ids + "-results"}
          className="min-h-14 w-full rounded-2xl border border-pulse-200 bg-white px-5 text-lg text-pulse-950 placeholder:text-pulse-950/60 focus:border-pulse-950 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pulse-950" />
      </form>
      <div hidden={menuOpen || !!query.trim()}><WorkerGuidance /></div>
      {status && !menuOpen && <p role="alert" className="mt-4 rounded-xl bg-pulse-50 p-3 text-sm">{status}</p>}
      <p id={ids + "-status"} role="status" className="sr-only">{query.trim() ? results.length ? results.length + (results.length === 1 ? " match" : " matches") : "No matches" : ""}</p>
      <ul id={ids + "-results"} aria-label="Matches" className="mt-3 space-y-1">
        {results.map(result => <li key={result.id}>
          {result.entry && (result.entry.action || !result.entry.href)
            ? <button type="button" onClick={() => choose(result)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4 text-left font-medium underline-offset-4 hover:underline">{result.label}</button>
            : <Link href={(result.entry?.href ?? result.href) as string} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4 font-medium underline-offset-4 hover:underline">
              <span>{result.label}</span>{result.hint && <span className="text-sm font-normal">{result.hint}</span>}</Link>}
        </li>)}
      </ul>
      {query.trim() && !results.length && <p className="mt-3 px-4">Nothing matches that yet. Try another word, or open the <button type="button" onClick={() => setMenuOpen(true)} className="min-h-11 font-semibold underline underline-offset-4">Menu</button>.</p>}
    </div>
    <PulseMenu open={menuOpen} onClose={closeMenu} entries={entries} status={status}
      onAction={entry => { if (entry.action !== "department") setMenuOpen(false); onAction(entry); }} />
  </main>;
}
