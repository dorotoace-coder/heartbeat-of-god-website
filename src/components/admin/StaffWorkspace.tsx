"use client";
import Link from "next/link";
import { workspaceBrand } from "@/lib/workspace-brand";

import MinistryLogo from "@/components/ui/MinistryLogo";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import ConductRequests from "./ConductRequests";
import DepartmentServiceReports from "./DepartmentServiceReports";
import DutyAbsences from "./DutyAbsences";
import MyNextAction from "./MyNextAction";
import WelcomeJourney from "./WelcomeJourney";
import AskH from "./AskH";
import TrainingHub from "@/components/admin/TrainingHub";
import PulseHelp from "@/components/admin/PulseHelp";
import PastorDashboard from "@/components/admin/PastorDashboard";
import PrivateMediaVault from "@/components/admin/PrivateMediaVault";
import PeopleIntake from "@/components/admin/PeopleIntake";
import FoundationSchool from "@/components/admin/FoundationSchool";
import Evangelism from "@/components/admin/Evangelism";
import FollowupBoard from "@/components/admin/FollowupBoard";
import ServiceAttendance from "@/components/admin/ServiceAttendance";
import TreasurySummary from "@/components/admin/TreasurySummary";
import MemberHome from "@/components/admin/MemberHome";
import dynamic from "next/dynamic";
const DutyPastorReport = dynamic(() => import("./DutyPastorReport"));
const ServicePreparation = dynamic(() => import("./ServicePreparation"), {loading: () => <p role="status">Opening service preparation…</p>});
import MemberProfile from "@/components/admin/MemberProfile";
import PastoratePilot from "./PastoratePilot";
import InvitationAccept from "./InvitationAccept";
import PulseHome from "./PulseHome";
import { isHomeView, pulseMenu, type MenuEntry, type Workspace } from "@/lib/pulse/menu";
import { useAccessFlags } from "@/lib/people/useAccessFlags";

/** One clear way back to the calm home from every screen the menu opens. */
function HomeLink() {
  return <nav aria-label="Pulse OS home" className="border-b border-pulse-100 bg-white px-5 print:hidden">
    <a href="/admin" className="inline-flex min-h-11 items-center gap-2 font-semibold text-pulse-950 underline-offset-4 hover:underline"><span aria-hidden="true">←</span> Home</a>
  </nav>;
}

function WorkspaceContent({ marriagesEnabled }: { marriagesEnabled: boolean }) {
  const params = useSearchParams();
  const requested = params.get("view");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [identityReady, setIdentityReady] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [accessError, setAccessError] = useState(false);
  const access = useAccessFlags();
  const [journeyRequest, setJourneyRequest] = useState(0);
  const [homeStatus, setHomeStatus] = useState("");
  const home = isHomeView(requested);
  useEffect(() => {
    let current = true;
    let verifiedUser: string | undefined;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (verifiedUser && session?.user.id && session.user.id !== verifiedUser)) window.location.reload();
    });
    async function load() {
      const { data } = await supabase.auth.getUser();
      if (!current) return;
      if (!data.user) {
        // Keep the page (for example an invitation link) so sign-in can return to it.
        window.location.replace(`/login?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      verifiedUser = data.user.id;
      const fullName = data.user.user_metadata?.full_name;
      if (typeof fullName === "string") setMemberName(fullName);
      const [result, available] = await Promise.all([
        supabase.rpc("staff_workspace"), supabase.rpc("staff_workspaces")
      ]);
      if (!current) return;
      setAccessError(!!result.error || !!available.error);
      if (!available.error && Array.isArray(available.data)) setWorkspaces(available.data);
      if (!result.error && ["pastor", "media", "attendance", "treasury", "school", "evangelism"].includes(result.data)) setWorkspace(result.data);
      setIdentityReady(true);
    }
    void load();
    return () => { current = false; listener.subscription.unsubscribe(); };
  }, []);
  if (!identityReady) return <p role="status" className="p-8">{requested === "help" ? "Opening Help…" : "Opening your workspace…"}</p>;
  async function runEntry(entry: MenuEntry) {
    if (entry.action === "journey") { setJourneyRequest(n => n + 1); return; }
    if (entry.action === "signout") { await supabase.auth.signOut(); window.location.replace("/login"); return; }
    if (entry.action === "department" && entry.department) {
      setHomeStatus("");
      const result = await supabase.rpc("choose_staff_workspace", { p_workspace: entry.department });
      if (result.error) { setHomeStatus("The department could not open. Try choosing it again."); return; }
      // Reopen the workspace so all role-bound child state is loaded afresh.
      window.location.assign(new URL("/admin?view=" + entry.department, window.location.origin));
    }
  }
  function screen() {
    if (home) return <PulseHome name={memberName} onAction={entry => void runEntry(entry)}
      status={homeStatus || (accessError ? "Staff access could not be checked. Your staff tools remain closed. Refresh to try again." : "")}
      entries={pulseMenu({ workspace, workspaces, pastoralAssignment: access.pastoralAssignment, marriagesEnabled })} />;
    if (requested === "invitation") return <InvitationAccept token={params.get("token") ?? ""} />;
    if (requested === "help") return <main id="main-content" className="mx-auto max-w-7xl bg-pulse-50 p-4 sm:p-8"><PulseHelp workspace={workspace} /></main>;
    if (requested === "concerns") return <ConductRequests />;
    if (requested === "profile") return <MemberProfile />;
    if (requested === "department-reports") return <main id="main-content" className="mx-auto max-w-3xl p-4 pb-28 sm:p-8"><DepartmentServiceReports /></main>;
    if (requested === "absences") return <main id="main-content" className="mx-auto max-w-3xl p-4 pb-28 sm:p-8"><DutyAbsences /></main>;
    if (requested === "next-action") return <main className="mx-auto max-w-3xl p-4 pb-28 sm:p-8"><MyNextAction /></main>;
    if (requested === "service-reports" && workspace !== "pastor") return <main id="main-content" className="mx-auto max-w-5xl p-4 sm:p-8"><DutyPastorReport /></main>;
    if (workspace === "pastor") return <PastorDashboard />;
    if (requested === "pastorate" && access.pastoralAssignment !== true) return <p role="status" className="p-6">{access.pastoralAssignment === null ? "Checking pastoral role…" : "This needs an active pastoral role."} <a className="underline" href="/admin">Go to Home</a></p>;
    if (requested === "pastorate") return <main className="mx-auto max-w-4xl p-6"><PastoratePilot /></main>;
    if (requested === "training") return <main className="mx-auto max-w-7xl p-4 sm:p-8"><a href="/admin?view=help" className="mb-5 inline-block min-h-11 text-pulse-900 underline">Help</a><TrainingHub /></main>;
    if (requested === "preparation") return <main className="mx-auto max-w-5xl p-4 sm:p-8"><ServicePreparation key={params.get("service") ?? ""} /></main>;
    if (!workspace && requested === "member") return <MemberHome name={memberName} accessError={accessError} restricted={false} />;
    if (!workspace) return <MemberHome name={memberName} accessError={accessError} restricted={!!requested} />;
    return <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      {workspaces.length > 1 && <label className="block font-semibold">My department
        <select className="mt-2 min-h-11 w-full rounded-lg border bg-white p-3" value={workspace} onChange={async event => {
          const result = await supabase.rpc("choose_staff_workspace", { p_workspace: event.target.value });
          if (result.error) { setAccessError(true); return; }
          // Reopen the chosen department so all role-bound child state is loaded afresh.
          window.location.assign(new URL("/admin?view=" + event.target.value, window.location.origin));
        }}>{workspaces.map(item => <option key={item} value={item}>{({media:"Media",attendance:"Attendance",treasury:"Treasury",school:"Foundation School",evangelism:"Evangelism",pastor:"Pastor dashboard"})[item]}</option>)}</select>
        {accessError && <p role="alert">The department could not open. Try choosing it again.</p>}
      </label>}
      <header className="flex items-center justify-between gap-3">
        <div><MinistryLogo className="mb-4" /><h1 className="text-xl font-semibold">{workspaceBrand.name}</h1><details><summary className="min-h-11 cursor-pointer py-2">Menu</summary><a href="/admin?view=next-action" className="inline-flex min-h-11 items-center text-pulse-900 underline">My next action</a> · <a href="/admin?view=preparation" className="inline-flex min-h-11 items-center text-pulse-900 underline">Service preparation</a> · <a href="/admin?view=training" className="mt-2 inline-block min-h-11 text-pulse-900 underline">Training</a> · {access?.pastoralAssignment && <><a href="/admin?view=pastorate" className="inline-block min-h-11 font-semibold text-pulse-900 underline">My pastoral role</a> · </>}<a href="/admin?view=profile" className="inline-block min-h-11 text-pulse-900 underline">My profile</a> · <Link href="/partnership" className="inline-block min-h-11 text-pulse-900 underline">My partnerships</Link> · <a href="/admin?view=help" className="inline-block min-h-11 text-pulse-900 underline">Help</a></details></div>
        <button onClick={async () => { await supabase.auth.signOut(); window.location.replace("/login"); }}>Sign out</button>
      </header>
      {(!requested || requested === workspace) && <MyNextAction />}
      {workspace === "evangelism" && requested === "followup" ? <FollowupBoard /> : requested && requested !== workspace ?
        <p>This page belongs to another department. <a className="underline" href="/admin">Go to Home</a></p> :
        workspace === "evangelism" ? <><a href="/admin?view=followup" className="inline-block min-h-11 text-pulse-900 underline">Open follow-up board</a><Evangelism /></> :
        workspace === "school" ? <FoundationSchool /> :
        workspace === "media" ? <PrivateMediaVault /> :
        workspace === "attendance" ? <><ServiceAttendance /><details className="rounded-xl border bg-white p-4"><summary className="min-h-11 cursor-pointer font-semibold">Add a person</summary><PeopleIntake /></details></> : <TreasurySummary />}
    </main>;
  }
  // Home stays calm: one inline worker prompt, no automatic popup. Getting started in the menu opens the journey.
  if (home) return <><WelcomeJourney name={memberName} automatic={false} showTrigger={false} openRequest={journeyRequest} />{screen()}</>;
  return <>{requested !== "invitation" && <HomeLink />}{marriagesEnabled && <nav aria-label="Ministry care" className="border-b border-pulse-100 bg-white px-5 py-3"><a href="/marriages" className="inline-flex min-h-11 items-center rounded-full bg-pulse-50 px-5 text-sm font-semibold text-pulse-950">Marriage &amp; Counselling</a></nav>}<WelcomeJourney name={memberName} automatic={requested === "overview"} />{screen()}<AskH key={requested ?? workspace} topic={requested ?? (workspace === "pastor" ? "overview" : workspace ?? "memberhome")} /></>;
}

export default function StaffWorkspace({ marriagesEnabled }: { marriagesEnabled: boolean }) {
  return <div className="pulse-workspace"><WorkspaceContent marriagesEnabled={marriagesEnabled} /></div>;
}
