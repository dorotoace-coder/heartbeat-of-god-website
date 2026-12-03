export type JourneyCourse = {
  id: string; title: string; revision: number; read: number; lessons: number;
  quiz_passed: boolean; approved: boolean; email_status: string | null;
};
export type JourneyState = {
  welcomed_at: string | null; training_emails: boolean; profile_complete: boolean;
  membership_reviewed: boolean; serving: boolean; courses: JourneyCourse[];
};
