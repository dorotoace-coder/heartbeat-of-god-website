"use client";

import WorkerArrivals from "./WorkerArrivals";
import PulseHint from "./PulseHint";
import { BentoGrid } from "@/components/magicui/bento-grid";
import { MemberAbsenceFlags } from "./MemberAbsenceFollowup";
import PreparationAttention from "./PreparationAttention";
import OperationsFlow from "./OperationsFlow";
import { useCallback, useEffect, useState } from "react";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import PastorStaffAccess from "./PastorStaffAccess";
import NewcomerAttention from "./NewcomerAttention";
import StaffInvitations from "./StaffInvitations";
import { useAccessFlags } from "@/lib/people/useAccessFlags";

const areas = [
  { name: "Attendance", detail: "Headcounts and newcomers", view: "attendance" },
  { name: "People", detail: "Directory and contact records", view: "members" },
  { name: "Treasury", detail: "Collections, confirmations and bank deposits", view: "treasury" },
  { name: "Media", detail: "Private raw footage, audio and images", view: "media" },
  { name: "Foundation School", detail: "Classes, teachers and progress", view: "school" },
  { name: "Evangelism", detail: "Outreach visits and assigned follow-ups", view: "evangelism" },
  { name: "Events", detail: "Service and program planning", view: "events" },
];
const areaName: Record<string, string> = Object.fromEntries(areas.map(area => [area.view, area.name]));

const tasks = [
  { key: "collections", label: "Collections to confirm", detail: "Pending until a second person confirms them.", view: "treasury" },
  { key: "deposits", label: "Bank deposits to verify", detail: "Check the bank record before you verify.", view: "treasury" },
  { key: "media", label: "Media awaiting review", detail: "Check the caption and use before approving.", view: "media" },
  { key: "followups", label: "Open outreach follow-ups", detail: "Street outreach only. Newcomers are listed below.", view: "evangelism" },
  { key: "school", label: "School requests without a class", detail: "Enrol them in a class in Foundation School.", view: "school" },
] as const;

type TaskKey = (typeof tasks)[number]["key"];
type Counts = Record<TaskKey, number | null>;
const emptyCounts: Counts = { collections: null, deposits: null, media: null, followups: null, school: null };

export default function PastorOverview() {
  const { treasurySeat } = useAccessFlags();
  const visible = <T extends { view: string }>(items: readonly T[]) => items.filter(item => item.view !== "treasury" || treasurySeat === true);
  const [counts, setCounts] = useState<Counts>(emptyCounts);
  const [loading, setLoading] = useState(true);
  const [partial, setPartial] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    let current = true;
    async function load() {
      setLoading(true);
      const [collections, deposits, media, followups, requests, enrollments] = await Promise.all([
        treasurySeat === true ? supabase.from("treasury_income").select("id", { count: "exact", head: true }).is("confirmed_at", null) : Promise.resolve({ count: null, error: null }),
        treasurySeat === true ? supabase.from("treasury_cash_deposits").select("id", { count: "exact", head: true }).is("verified_at", null) : Promise.resolve({ count: null, error: null }),
        supabase.from("media_asset_reviews").select("asset_path", { count: "exact", head: true }).eq("status", "in_review"),
        supabase.from("outreach_contacts").select("id", { count: "exact", head: true }).not("followup_date", "is", null).is("completed_at", null),
        supabase.from("congregation_people").select("id").eq("requests_school", true),
        supabase.from("foundation_students").select("person_id"),
      ]);
      if (!current) return;
      const results = { collections, deposits, media, followups };
      const assigned = new Set((enrollments.data ?? []).map(row => row.person_id));
      setCounts({
        collections: collections.error ? null : collections.count,
        deposits: deposits.error ? null : deposits.count,
        media: media.error ? null : media.count,
        followups: followups.error ? null : followups.count,
        school: requests.error || enrollments.error ? null : (requests.data ?? []).filter(row => !assigned.has(row.id)).length,
      });
      setPartial(Object.values(results).some(result => !!result.error) || !!requests.error || !!enrollments.error);
      setLoading(false);
    }
    void load();
    return () => { current = false; };
  }, [revision, treasurySeat]);

  return <section className="space-y-6">
    <header className="rounded-3xl bg-pulse-900 p-7 text-white">
      <p className="text-sm uppercase tracking-[0.2em] text-pulse-gold">Heartbeat of God Ministry</p>
      <div className="flex min-w-0 items-center gap-1">
        <h1 className="mt-2 font-serif text-3xl">Pastor&apos;s workspace</h1>
        <PulseHint label="Pastor workspace">Open Menu and then More for ministry tools. To invite a new worker, scroll to Staff invitations.</PulseHint>
      </div>
      <p className="mt-2 text-pulse-100">See what needs attention, then open each department.</p>
    </header>
    <Link href="/admin?view=service-reports" className="inline-flex min-h-11 items-center rounded-xl border border-pulse-200 bg-white px-4 font-semibold text-pulse-900">Open service reports</Link>
    <PreparationAttention />
    <WorkerArrivals key={revision} overview />
    <div className="rounded-3xl border border-pulse-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="mt-1 font-serif text-2xl text-pulse-900">Needs your attention</h2></div>
        <button type="button" onClick={refresh} disabled={loading} className="min-h-11 rounded-xl border border-pulse-200 px-4 text-sm font-semibold text-pulse-900 disabled:opacity-50">Refresh counts</button>
      </div>
      {partial && <p role="alert" className="mt-3 text-sm text-red-800">Some counts could not load. Open the department for its current records.</p>}
      <BentoGrid className="mt-5 auto-rows-auto grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible(tasks).map(task => <Link key={task.key} href={`/admin?view=${task.view}`} className="rounded-2xl border border-pulse-100 bg-pulse-25 p-5 shadow-[0_8px_20px_-18px_#2e1252] motion-safe:transition motion-safe:hover:-translate-y-1 hover:border-pulse-400 hover:bg-pulse-50">
          <span className="text-3xl font-semibold tabular-nums text-pulse-900">{loading ? "…" : counts[task.key] === null ? <span className="text-base">Couldn’t count</span> : <AnimatedNumber value={counts[task.key]!} />}</span>
          <h3 className="mt-2 font-semibold text-slate-950">{task.label}</h3>
          <p className="mt-1 text-sm text-slate-600">{task.detail}</p>
          <span className="mt-4 inline-block text-sm font-semibold text-pulse-900">Open {areaName[task.view]} →</span>
        </Link>)}
      </BentoGrid>
      <MemberAbsenceFlags refreshKey={revision} />
      <NewcomerAttention refreshKey={revision} />
      <p className="mt-4 text-xs text-slate-500">Counts show records you can see. They are not a financial check.</p>
    </div>
    <OperationsFlow />
    <PastorStaffAccess />
    <StaffInvitations />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {visible(areas).map(area => <Link key={area.view} href={`/admin?view=${area.view}`}
        className="rounded-2xl border border-pulse-100 bg-white p-5 text-slate-950 shadow-sm transition hover:border-pulse-400 hover:shadow-md">
        <h2 className="font-semibold text-pulse-900">{area.name}</h2>
        <p className="mt-1 text-sm text-slate-600">{area.detail}</p>
        <span className="mt-5 inline-block text-sm font-semibold text-pulse-900">Open {area.name} →</span>
      </Link>)}
    </div>
  </section>;
}
