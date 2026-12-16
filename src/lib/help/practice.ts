export type Progress = {
  started_at: string | null;
  practised_at: string | null;
  attempts: number;
  score: number | null;
  completed_at: string | null;
};

export function stage(row: Progress) {
  if (row.completed_at) return "Completed";
  if (row.attempts) return "Retry assessment";
  if (row.practised_at) return "Ready for assessment";
  return row.started_at ? "Practising" : "Not started";
}

type Question = [prompt: string, ...choices: [string, string, string]];
type Exercise = {
  example: string;
  practice: [Question, Question];
  hint: string;
  assessment: [Question, Question];
  review: string;
};

// Fixed choices only. No live fields, names, files or ministry record identifiers.
export const exercises = {
  Media: {
    example: "The team has a 70 MB rehearsal video. It needs private review.",
    practice: [
      ["Choose the upload route", "Private files up to 50 MB", "Shared Drive folder", "Public website"],
      ["What do you add in Pulse?", "A public post", "A second copy", "The link under Large videos"],
    ],
    hint: "For a large file, use the shared folder and add its link in Large videos.",
    assessment: [
      ["Is a private upload public?", "Yes", "No", "Only on Sundays"],
      ["How do you prepare a sermon for review?", "Save a draft in Sermons", "Publish immediately", "Delete the original"],
    ],
    review: "Private files stay with the team. A sermon draft lets the Pastor review before publishing.",
  },
  Attendance: {
    example: "At a practice service, 4 men, 5 women and 3 children attended. Two of them were first timers.",
    practice: [
      ["Choose the total headcount", "12", "14", "10"],
      ["Choose the first-timer count", "0", "12", "2"],
    ],
    hint: "Add men, women and children once. Report first timers separately.",
    assessment: [
      ["The count already exists. What next?", "Add another service", "Check Recent headcounts", "Submit again"],
      ["The saved count is wrong. What do you do?", "Change the next service", "Submit a second count", "Use an authorised correction or ask a leader"],
    ],
    review: "Check Recent headcounts before retrying. Correct the original record through an authorised person.",
  },
  Treasury: {
    example: "A fictional offering includes cash and a bank transfer for the same service.",
    practice: [
      ["Choose how to record it", "Cash only", "One combined cash entry", "Separate entries by method"],
      ["Choose the cash verification", "No counters", "Two cash counters", "Only the giver"],
    ],
    hint: "Separate payment methods. Record both cash counters.",
    assessment: [
      ["Who confirms your entry?", "Another authorised person", "You alone", "Any visitor"],
      ["When do you record a bank deposit?", "Before counting", "After confirmation with a bank reference", "As soon as the service starts"],
    ],
    review: "A second person confirms the collection. Check the deposit against the bank receipt.",
  },
  Pastorate: {
    example: "The scheduled reader cannot attend the rehearsal. Prepare a handover.",
    practice: [
      ["Who do you contact first?", "Nobody", "The service coordinator", "The whole congregation"],
      ["Choose a handover", "Confirm a backup and the cue", "Assume someone will read", "Skip rehearsal"],
    ],
    hint: "Work with the coordinator and make sure the backup knows when to start.",
    assessment: [
      ["Before leading a service, check…", "Only the start time", "Only the room", "Your assignment and authority"],
      ["How do you follow up after rehearsal?", "Agree an improvement, owner and review date", "Leave it to chance", "Remove the assignment"],
    ],
    review: "Stay within your assignment and agree who will follow up and when.",
  },
  "Foundation School": {
    example: "The sample class is in week 2. The learner attended today.",
    practice: [
      ["Choose the register", "Week 1", "Week 3", "Week 2"],
      ["Mark the sample learner", "Present", "Absent", "Graduated"],
    ],
    hint: "Match the teaching week first. Mark what happened today.",
    assessment: [
      ["What do you check before marking?", "Only the month", "Class, week and learner", "Only the total"],
      ["When does a real mark save?", "At graduation", "When you select Present or Absent", "After four weeks"],
    ],
    review: "Choose the right class, week and learner. A real attendance choice saves immediately.",
  },
  Evangelism: {
    example: "You spoke with three visitors. One agreed to a follow-up call.",
    practice: [
      ["How many people were reached?", "3", "1", "2"],
      ["Whose contact details may you record?", "All three", "Only the person who agreed", "Anyone nearby"],
    ],
    hint: "Count everyone reached. Record contact details only with permission.",
    assessment: [
      ["What does a promised follow-up need?", "Only a name", "Only a location", "A date and worker"],
      ["Where can you check the saved visit?", "A new entry", "Recent visits", "The class register"],
    ],
    review: "Choose a date and worker. Verify the saved visit before trying again.",
  },
  "Follow-up": {
    example: "An assigned person agreed to a call. They did not answer today.",
    practice: [
      ["Choose the outcome", "Conversation completed", "Attempted contact", "Declined support"],
      ["Choose the next action", "Close as reached", "Create a duplicate", "Schedule the next attempt"],
    ],
    hint: "An unanswered call is an attempt. Leave a clear next step.",
    assessment: [
      ["Which filter shows your own tasks?", "Assigned to me", "Unassigned", "All sources"],
      ["What should you check after saving?", "Only the name", "Nothing", "The status and next contact date"],
    ],
    review: "Use Assigned to me. Refresh the board and check the status and next contact date.",
  },
} satisfies Record<string, Exercise>;

export type PracticeDepartment = keyof typeof exercises;
