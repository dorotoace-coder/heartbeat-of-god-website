export type PulseGuide = {
  id: string; title: string; where: string; summary: string;
  steps: string[]; confirmation: string; recovery: string; narration?: string;
};

export const signInGuide: PulseGuide = {
  id: "signin", title: "Sign in or reset my password", where: "Pulse OS sign in",
  summary: "Use the email connected to your ministry account.",
  steps: ["Open Pulse OS sign in and enter your email and password.",
    "If you forgot your password, choose Forgot password and check your inbox and spam folder.",
    "Open the newest reset email, set your password, then return to Pulse OS with the same email."],
  confirmation: "Your member home or assigned workspace opens.",
  recovery: "An expired or already used link needs a fresh reset email. If the wrong workspace opens, check the account under My profile.",
};

export function helpAnswer(question: string, guides: PulseGuide[], current?: string) {
  const text = question.trim().toLowerCase();
  if (!text) return null;
  if (/password|log[ -]?in|sign[ -]?in|reset link/.test(text))
    return { guide: signInGuide, answer: signInGuide.steps.join(" ") };
  const authorised = guides.some(g => g.id === current);
  if (authorised && ["media","treasury","attendance"].includes(current ?? "") && /service|calendar/.test(text)) return { guide: null, answer: "Choose the service beside your report or recording. If it is missing, select Add service, enter its name, date and start time (Lagos time), then Save service. An existing service at that time is reused. Future services become available for reports on their date." };
  if (authorised && current === "media" && /draft|publish|recording|duplicate/.test(text)) return { guide: null, answer: "Use Website recordings to add a title and video link, then Save draft. Drafts stay private until the Pastor publishes them. Upload source files in Private files & review. If the link is already listed, edit the existing recording. Failed saves keep your details so you can retry." };
  const recovery = /sav(e|ing)|submit|fail|error|can't|cannot|couldn.t|missing|stuck|won.t|didn.t/.test(text);
  const words = text.match(/[a-z0-9]+/g)?.filter(w => w.length > 2 &&
    !["how","can","the","what","this","that","with","have","from","why","not","did","does","save","saved","help","work","please","need","want","could","couldn","didn","show","where","find","should","would","able","about","there","will"].includes(w)) ?? [];
  const ranked = guides.filter(g => g.id !== "all-guides" && g.id !== "signin").map(guide => {
    const title = (guide.id+" "+guide.title).toLowerCase();
    const body = [guide.summary,guide.where,...guide.steps].join(" ").toLowerCase();
    const score = words.reduce((sum,w) => sum + (title.includes(w) ? 6 : body.includes(w) ? 1 : 0),0);
    return { guide, score };
  }).filter(g => g.score > 0).sort((a,b) => b.score-a.score);
  const guide = ranked[0]?.guide ?? (recovery ? guides.find(g => g.id===current) : undefined);
  if (guide) return { guide, answer: recovery ? guide.recovery : guide.steps.join(" ") };
  if (/upload|file|media/.test(text) && /fail|interrupt|retry/.test(text)) return { guide: null, answer: "Keep the original file. Check your connection and select the same file to resume or retry the upload. Confirm it appears in your Media Vault before uploading another copy." };
  if (recovery) return { guide: null, answer: "Keep your entries on screen. Check required fields and your connection. If a save was interrupted, look for the saved entry before retrying the same details." };
  return { guide: null, answer: "I couldn’t match that question to one of your guides. Try the name of the task or choose a guide in Pulse OS Help." };
}
