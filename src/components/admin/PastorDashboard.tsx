"use client";
import { workspaceBrand } from "@/lib/workspace-brand";

import MinistryLogo from "@/components/ui/MinistryLogo";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { AdminContext } from "@/lib/permissions";
import type { UserRole } from "@/lib/types";
import PastorOverview from "./PastorOverview";
import TrainingHub from "./TrainingHub";
import PastoratePilot from "./PastoratePilot";
import PrivateMediaVault from "./PrivateMediaVault";
import PeopleDirectory from "./PeopleDirectory";
import SchoolAdministration from "./SchoolAdministration";
import Evangelism from "./Evangelism";
import FollowupBoard from "./FollowupBoard";
import dynamic from "next/dynamic";
const ServicePreparation = dynamic(() => import("./ServicePreparation"), {loading: () => <p role="status">Opening service preparation…</p>});
import ServiceAttendance from "./ServiceAttendance";
import TreasurySummary from "./TreasurySummary";
import { EventsView } from "./EventsView";
import { InquiriesView } from "./InquiriesView";
import { DailyWordView } from "./DailyWordView";
import { PrayerWallView } from "./PrayerWallView";

import LiveMeetings from "./LiveMeetings";
import DepartmentsView from "./DepartmentsView";
import { useAccessFlags } from "@/lib/people/useAccessFlags";

const navigation = [
  ["overview", "Overview"], ["profile", "My profile"], ["help", "Pulse OS Help"], ["live", "Live Church"], ["training", "Training"], ["pastorate", "Pastorate"], ["preparation", "Service preparation"], ["attendance", "Attendance"], ["members", "People"], ["departments", "Departments"],
  ["treasury", "Treasury"], ["media", "Media"], ["school", "Foundation School"],
  ["followup", "Follow-up"], ["evangelism", "Evangelism"], ["events", "Events"], ["inquiries", "Intake Inbox"],
  ["dailyword", "Daily Word"], ["prayerwall", "Prayer Wall"],
] as const;

export default function PastorDashboard() {
  const params = useSearchParams();
  const requested = params.get("view") ?? "overview";
  const view = navigation.some(([id]) => id === requested) ? requested : "overview";
  const [name, setName] = useState("Pastor");
  // Treasury is shown only to the holder of a Treasury seat, never to a second administrator.
  const { treasurySeat } = useAccessFlags();
  const menu = navigation.filter(([id]) => id !== "treasury" || treasurySeat === true);
  const [role, setRole] = useState<UserRole>("pastor");

  useEffect(() => {
    let active = true;
    async function load() {
      const identity = await supabase.auth.getUser();
      if (!identity.data.user) return;
      const profile = await supabase.from("profiles").select("full_name,role")
        .eq("id", identity.data.user.id).maybeSingle();
      if (!active || profile.error || !profile.data) return;
      if (profile.data.full_name) setName(profile.data.full_name);
      if (profile.data.role === "owner" || profile.data.role === "pastor") setRole(profile.data.role);
    }
    void load();
    return () => { active = false; };
  }, []);

  function content() {
    switch (view) {
      case "live": return <LiveMeetings />;
      case "pastorate": return <PastoratePilot />;
      case "training": return <TrainingHub />;
      case "preparation": return <ServicePreparation key={params.get("service") ?? ""} />;
      case "attendance": return <ServiceAttendance />;
      case "members": return <PeopleDirectory />;
      case "departments": return <DepartmentsView />;
      case "treasury": return treasurySeat === null ? <p role="status">Checking Treasury access…</p> : treasurySeat === false ? <p role="status" className="rounded-2xl bg-white p-6">Treasury is limited to the Pastor and the Treasury Leader.</p> : <TreasurySummary />;
      case "media": return <PrivateMediaVault />;
      case "school": return <SchoolAdministration />;
      case "followup": return <FollowupBoard />;
      case "evangelism": return <Evangelism />;
      case "events": return <EventsView />;
      case "inquiries": return <InquiriesView />;
      case "dailyword": return <DailyWordView />;
      case "prayerwall": return <PrayerWallView />;
      default: return <PastorOverview />;
    }
  }

  return <AdminContext.Provider value={{ role }}>
    <div className="min-h-screen bg-[#f5f2f7] text-slate-950">
      <header className="border-b border-purple-100 bg-white px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4"><MinistryLogo /><div><p className="font-serif text-xl font-semibold text-[#2e1252]">{workspaceBrand.name}</p>
            <p className="text-xs text-slate-600">Pastor&apos;s workspace · {name}</p></div></div>
          <button className="min-h-11 rounded-lg border border-purple-200 px-4 text-sm text-purple-950"
            onClick={async () => { await supabase.auth.signOut(); window.location.replace("/login"); }}>Sign out</button>
        </div>
        <details key={view} className="mx-auto mt-3 max-w-7xl">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Workspace menu · {menu.find(([id]) => id===view)?.[1] ?? "Overview"}</summary>
        <nav aria-label="Pastor workspaces" className="mx-auto mt-4 flex max-w-7xl flex-wrap gap-2">
          {menu.map(([id, label]) => <Link key={id} href={id === "overview" ? "/admin?view=pastor" : `/admin?view=${id}`}
            aria-current={view === id ? "page" : undefined}
            className={`rounded-full px-3 py-2 text-sm font-medium transition ${view === id ? "bg-[#2e1252] text-white" : "bg-purple-50 text-purple-950 hover:bg-purple-100"}`}>{label}</Link>)}
        </nav>
        </details>
      </header>
      <main id="main-content" className="mx-auto max-w-7xl p-4 sm:p-8">{content()}</main>
    </div>
  </AdminContext.Provider>;
}
