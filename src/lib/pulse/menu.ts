/**
 * What the calm Pulse OS home can open for one worker. Pure functions only, so the
 * menu and the search box list exactly the same sections and tests can run without a browser.
 * Access is still enforced by each screen and by the database; this only decides what to show.
 */
export type Workspace = "pastor" | "media" | "attendance" | "treasury" | "school" | "evangelism" | "followup";

export type MenuEntry = {
  id: string;
  label: string;
  /** Where the entry opens. Absent for entries that run an action instead. */
  href?: string;
  /** Department switches call choose_staff_workspace first; the journey opens a dialog. */
  action?: "department" | "journey" | "signout";
  department?: Workspace;
  keywords: string;
  group: "work" | "personal" | "account";
};

export const departmentLabels: Record<Workspace, string> = {
  pastor: "Pastor dashboard", media: "Media", attendance: "Attendance",
  treasury: "Treasury", school: "Foundation School", evangelism: "Evangelism", followup: "Follow-up",
};

const departmentKeywords: Record<Workspace, string> = {
  pastor: "pastor overview dashboard people members events inquiries",
  media: "media recordings uploads files vault publish",
  attendance: "attendance headcount record visitor first-timer newcomer intake",
  treasury: "treasury collections deposits finance money offering",
  school: "foundation school students classes",
  evangelism: "evangelism outreach souls convert",
  followup: "followup follow-up newcomer first-timer contact",
};

export function isHomeView(view: string | null | undefined) {
  return !view || view === "home";
}

export function greetingFor(hour: number) {
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export function firstNameOf(name: string | null | undefined) {
  return name?.trim().split(/\s+/)[0] ?? "";
}

export function pulseMenu({ workspace, workspaces, pastoralAssignment, marriagesEnabled }: {
  workspace: Workspace | null;
  workspaces: Workspace[];
  pastoralAssignment: boolean | null;
  marriagesEnabled: boolean;
}): MenuEntry[] {
  const entries: MenuEntry[] = [];
  if (workspace === "pastor") entries.push({ id: "pastor", label: departmentLabels.pastor, href: "/admin?view=pastor", keywords: departmentKeywords.pastor, group: "work" });
  entries.push({ id: "next-action", label: "My next action", href: "/admin?view=next-action", keywords: "next action tasks duties to do today", group: "work" });
  const departments = workspaces.length ? workspaces : workspace ? [workspace] : [];
  for (const item of departments) {
    if (workspace === "pastor" && item === "pastor") continue;
    entries.push({
      id: "department-" + item,
      label: item === "pastor" ? departmentLabels.pastor : "My department: " + departmentLabels[item],
      href: "/admin?view=" + item,
      // Opening another department switches the active assignment exactly as the old selector did.
      action: item === workspace ? undefined : "department",
      department: item,
      keywords: "department workspace " + departmentKeywords[item],
      group: "work",
    });
  }
  entries.push(
    { id: "my-department-reports", label: "My department reports", href: "/admin?view=department-reports", keywords: "submit department service report", group: "work" },
    { id: "absences", label: "Absences and cover", href: "/admin?view=absences", keywords: "absence notice cannot make it acknowledge cover", group: "work" },
    { id: "preparation", label: "Service preparation", href: "/admin?view=preparation", keywords: "service preparation duties prepare sunday rota funding receipt", group: "work" },
    { id: "training", label: "Training", href: "/admin?view=training", keywords: "training lessons courses learn foundation", group: "work" },
  );
  if (workspace === "pastor" || pastoralAssignment === true) entries.push({ id: "service-reports", label: "Service reports", href: "/admin?view=service-reports", keywords: "duty pastor service report submit review", group: "work" });
  if (pastoralAssignment === true) entries.push({ id: "pastorate", label: "My pastoral role", href: "/admin?view=pastorate", keywords: "pastorate pastoral assignment care", group: "work" });
  if (marriagesEnabled) entries.push({ id: "marriages", label: "Marriage & Counselling", href: "/marriages", keywords: "marriage counselling counseling care couples", group: "work" });
  if (!workspace) entries.push(
    { id: "member", label: "My member home", href: "/admin?view=member", keywords: "member home welcome", group: "personal" },
    { id: "serve", label: "Find a place to serve", href: "/departments", keywords: "serve volunteer departments join", group: "personal" },
  );
  entries.push(
    { id: "journey", label: "Getting started", action: "journey", keywords: "getting started welcome journey tour new", group: "personal" },
    { id: "help", label: "Help", href: "/admin?view=help", keywords: "help guides how pulse os support", group: "personal" },
    { id: "concerns", label: "Raise a concern", href: "/admin?view=concerns", keywords: "conduct private conversation review concern misconduct", group: "personal" },
    { id: "profile", label: "My profile", href: "/admin?view=profile", keywords: "profile contact details phone email preferences", group: "personal" },
    { id: "partnership", label: "My partnerships", href: "/partnership", keywords: "partnership giving commitments", group: "personal" },
    { id: "signout", label: "Sign out", action: "signout", keywords: "sign out log out logout leave", group: "account" },
  );
  return entries;
}

/** Every word typed must appear in the entry's name or keywords. */
export function searchEntries<T extends { label: string; keywords: string }>(entries: T[], query: string) {
  const words = query.toLowerCase().match(/[a-z0-9&]+/g) ?? [];
  if (!words.length) return [];
  return entries
    .map(entry => {
      const label = entry.label.toLowerCase(), all = label + " " + entry.keywords.toLowerCase();
      if (!words.every(word => all.includes(word))) return null;
      return { entry, score: words.reduce((sum, word) => sum + (label.includes(word) ? 2 : 1), 0) };
    })
    .filter((match): match is { entry: T; score: number } => !!match)
    .sort((a, b) => b.score - a.score)
    .map(match => match.entry);
}
