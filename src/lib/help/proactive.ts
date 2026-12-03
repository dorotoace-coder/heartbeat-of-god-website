export type HelpReason = "signin" | "save" | "upload";
export const assistance = {
  signin: { prompt: "Having trouble signing in? I can guide you.", question: "Help me sign in or reset my password" },
  save: { prompt: "That save needs a check. Would you like help?", question: "My save didn’t work" },
  upload: { prompt: "Upload interrupted? I can help you retry.", question: "My media upload failed" },
} as const;
/** Only an allowlisted reason crosses this boundary: no emails, errors or form data. */
export function offerHelp(reason: HelpReason) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pulse-help", { detail: reason }));
}
