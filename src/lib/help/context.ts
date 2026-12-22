// Match authored task keys only. Questions stay in memory and never trigger actions.
const tasks = [
  ["whatsapp", "How do I change WhatsApp messages?", /whatsapp/i, "Verify your mobile number by text, then choose Turn on or Turn off for each topic. Changes save separately from your profile."],
  ["pick-account", "How do I find someone by name?", /find someone|choose a person|search by name/i, "Start typing a name. Check the title and sign-in address, then select the right person. Use Change if needed."],
  ["team-access", "How do I assign both workspaces?", /both|team access|workspace access/i, "Choose a worker by name. Select Both workspaces only if they serve in both departments. Review and confirm the change."],
  ["concern", "How do I raise a concern?", /concern|misconduct|private conversation/i, "Choose a reviewer without a conflict. Confirm that your login email is safe before sending. Do not share details with Wordie."],
  ["series", "How do I plan several services?", /multiple services|several services|rotation|series/i, "Select coordinators in order, rotate them, then review each date. Skipped dates stay unchanged. Save once to request confirmation."],
  ["repeat", "How do I repeat duties?", /repeat|recurring|checklist|copy duties/i,
    "Open Repeat a service checklist. Review the previous service, workers and deadlines, then assign the selected duties. Each worker confirms again."],
  ["prepare", "How do I prepare for service?", /prepar|rehears|coordinator|backup/i],
  ["arrival", "What if I’m running late?", /running late|punctual|arrival time/i, "Open Arrivals. Select your service and enter the time you expect to arrive in WAT. This does not check you in."],
  ["assigned", "Who should I follow up with?", /assigned|follow[ -]?up|due today/i],
  ["visit", "How do I record a visit?", /visit|outreach|people reached/i],
  ["teacher", "I can’t find a teacher", /teacher|missing name|name.*missing|not.*list/i,
    "Check Assigned teacher first. For a new teacher, check that their login is confirmed and their profile has a name. Media, Attendance, Treasury and outreach workers cannot be added here."],
  ["enrol", "How do I enrol a student?", /enrol|student|learner/i],
  ["class", "How do I choose a class?", /class|register/i],
  ["upload", "How do I upload a file?", /upload|large video/i],
  ["count", "How do I record attendance?", /head ?count|attendance|children|women/i],
  ["collection", "How do I record a collection?", /collection|offering|giving/i],
  ["service", "My service is missing", /service|calendar/i,
    "Check the date and time first. If the service is missing, use Add service to save its name, date and Lagos start time. Future services appear for reporting on the day."],
  ["duty", "How do I reply to a duty?", /duty|duties|serve|accept|decline|availability/i],
  ["absence", "I can’t make it", /absen|miss|make it|cover/i],
  ["report", "How do I submit my report?", /report|submit/i],
  ["course", "Where is my course?", /course|lesson|training/i],
  ["newcomer", "How do I add a newcomer?", /newcomer|visitor/i],
] as const;

export function pageHelp(keys: string[], question: string) {
  const available = tasks.filter(([key]) => keys.includes(key));
  const suggestions = available.slice(0, 2).map(([, prompt]) => prompt);
  // Preserve sign-in and interrupted-save recovery instructions.
  if (/password|log[ -]?in|sign[ -]?in|fail|error|retry|interrupted|didn.t work|(?:won.t|can.t|cannot|couldn.t|didn.t|unable to) (?:save|submit|upload)/i.test(question))
    return { suggestions, match: null };
  const entry = available.find(([, , terms]) => terms.test(question));
  return { suggestions, match: entry ? { key: entry[0], answer: entry[3] } : null };
}
