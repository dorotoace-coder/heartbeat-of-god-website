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
const PracticeReport = dynamic(() => import("./PracticeReport"));
const LeadershipAssignments = dynamic(() => import("./LeadershipAssignments"), {
  loading: () => <p role="status">Opening Leadership &amp; Assignments…</p>,
});
const DutyPastorReport = dynamic(() => import("./DutyPastorReport"));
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

type NavItem = readonly [id: string, label: string];

/** The few places a pastor opens most. Treasury shows only for the Treasury seat. */
const mainNavigation: readonly NavItem[] = [
  ["overview", "Overview"], ["service-reports", "Service reports"], ["preparation", "Service preparation"], ["attendance", "Attendance"],
  ["members", "People"], ["followup", "Follow-up"], ["media", "Media"], ["treasury", "Treasury"],
];
/** Everything else, grouped under More. Profile and Help live in the Home menu. */
const moreNavigation: readonly { title: string; items: readonly NavItem[] }[] = [
  { title: "Ministry", items: [["leadership", "Leadership & Assignments"], ["worker-progress", "Worker training progress"], ["school", "Foundation School"], ["training", "Training"], ["departments", "Departments"], ["evangelism", "Evangelism"], ["pastorate", "Pastoral roles"]] },
  { title: "Website", items: [["events", "Events"], ["dailyword", "Daily Word"], ["prayerwall", "Prayer wall"], ["inquiries", "Inbox"], ["live", "Live service links"]] },
];
const navigation: readonly NavItem[] = [...mainNavigation, ...moreNavigation.flatMap(group => group.items)];
const viewHref = (id: string) => id === "overview" ? "/admin?view=pastor" : `/admin?view=${id}`;

export default function PastorDashboard() {
  const params = useSearchParams();
  const requested = params.get("view") ?? "overview";
  const view = navigation.some(([id]) => id === requested) ? requested : "overview";
  const [name, setName] = useState("");
  // Treasury is shown only to the holder of a Treasury seat, never to a second administrator.
  const { treasurySeat, leadPastor } = useAccessFlags();
  const mainMenu = mainNavigation.filter(([id]) => id !== "treasury" || treasurySeat === true);
  const inMore = moreNavigation.some(group => group.items.some(([id]) => id === view));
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
      case "service-reports": return <DutyPastorReport />;
      case "preparation": return <ServicePreparation key={params.get("service") ?? ""} />;
      case "attendance": return <ServiceAttendance />;
      case "members": return <PeopleDirectory lead={leadPastor === true} />;
      case "departments": return <DepartmentsView />;
      case "treasury": return treasurySeat === null ? <p role="status">Checking Treasury access…</p> : treasurySeat === false ? <p role="status" className="rounded-2xl bg-white p-6">Treasury is limited to the Pastor and the Treasury Leader.</p> : <TreasurySummary />;
      case "media": return <PrivateMediaVault />;
      case "worker-progress": return leadPastor === true ? <PracticeReport /> :
        <p role="status">{leadPastor === null ? "Checking access…" : "Only the Lead Pastor can review worker progress."}</p>;
      case "leadership": return leadPastor === true ? <LeadershipAssignments /> :
        <p role="status">{leadPastor === null ? "Checking access…" : "Only the Lead Pastor can manage these assignments."}</p>;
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
    <div className="min-h-screen bg-pulse-50 text-slate-950">
      <header className="border-b border-pulse-100 bg-white px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4"><MinistryLogo /><div><p className="font-serif text-xl font-semibold text-pulse-900">{workspaceBrand.name}</p>
            <p className="text-xs text-slate-600">Pastor&apos;s workspace{name ? ` · ${name}` : ""}</p></div></div>
          <button className="min-h-11 rounded-lg border border-pulse-200 px-4 text-sm text-pulse-950"
            onClick={async () => { await supabase.auth.signOut(); window.location.replace("/login"); }}>Sign out</button>
        </div>
        <details key={view} className="mx-auto mt-3 max-w-7xl">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Menu · {navigation.find(([id]) => id === view)?.[1] ?? "Overview"}</summary>
          <nav aria-label="Pastor menu" className="mt-3 space-y-3">
            <ul className="flex flex-wrap gap-2">{mainMenu.map(item => <NavPill key={item[0]} item={item} current={view} />)}</ul>
            <details open={inMore}>
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-950">More</summary>
              {moreNavigation.map(group => <div key={group.title} className="mt-2">
                <p className="text-xs font-semibold text-slate-600">{group.title}</p>
                <ul className="mt-1 flex flex-wrap gap-2">{group.items.filter(([id]) => !["leadership","worker-progress"].includes(id) || leadPastor === true).map(item => <NavPill key={item[0]} item={item} current={view} />)}</ul>
              </div>)}
            </details>
          </nav>
        </details>
      </header>
      <main id="main-content" className="mx-auto max-w-7xl p-4 sm:p-8">{content()}</main>
    </div>
  </AdminContext.Provider>;
}

function NavPill({ item: [id, label], current }: { item: NavItem; current: string }) {
  return <li><Link href={viewHref(id)} aria-current={current === id ? "page" : undefined}
    className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition ${current === id ? "bg-pulse-900 text-white" : "bg-pulse-50 text-pulse-950 hover:bg-pulse-100"}`}>{label}</Link></li>;
}
