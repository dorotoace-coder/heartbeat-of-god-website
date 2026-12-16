"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReviewButton } from "./WorkerGuidance";

// Only authored instructions on rendered controls. Never read field values or click on behalf of a worker.
export function visibleSteps(scope?: HTMLElement | null) {
  const seen = new Set<string>();
  return Array.from((scope ?? document).querySelectorAll<HTMLElement>(scope ? "[data-h-step]" : ".pulse-workspace [data-h-step]")).filter(el => {
    const note = el.dataset.hStep;
    // Chromium can report layout boxes for collapsed details.
    const closed = el.closest("details:not([open])");
    if (closed && (el !== closed.querySelector(":scope > summary") ||
        closed.parentElement?.closest("details:not([open])"))) return false;
    if (!note || seen.has(note) || el.closest('[hidden],[inert],[aria-hidden="true"]') ||
        !el.getClientRects().length || getComputedStyle(el).visibility !== "visible") return false;
    seen.add(note);
    return true;
  });
}

const action = "min-h-11 rounded-xl px-3 text-sm font-semibold focus-visible:outline-2";

const checks = {
  Pastorate: [0, "What should you check before rehearsal?", "My assignment and who is covering", "Only the start time", "Confirm responsibilities and a backup before the service."],
  "Foundation School": [1, "When does an attendance mark save?", "At the end of the class", "When I choose Present or Absent", "Check the class, week and learner first. Each mark saves immediately."],
  "Follow-up": [0, "A call went unanswered. What should you record?", "An attempt and the next step", "A completed conversation", "Record what happened. An unanswered call is an attempt."],
  Evangelism: [1, "When can I record contact details?", "Whenever someone attends", "After they agree to follow-up", "Ask permission before recording contact details."],
  Attendance: [0, "Do first timers count towards the total?", "Yes, count each person once", "No, leave them out", "Include them in men, women or children. Mark first timers separately without adding them twice."],
  Treasury: [1, "Who confirms a collection?", "The person who entered it", "A second authorised person", "Another authorised person checks and confirms the entry."],
  Media: [1, "Does a private upload appear on the website?", "Yes, immediately", "No, it stays private", "Use Sermons to prepare a website draft for review."],
} as const;

export function departmentFor(step?: HTMLElement) {
  const name = step?.closest<HTMLElement>("[data-h-tutorial]")?.dataset.hTutorial;
  return name && Object.hasOwn(checks, name) ? name as keyof typeof checks : null;
}

function QuickCheck({ department, finish }: { department: keyof typeof checks; finish: () => void }) {
  const params = new URLSearchParams(window.location.search);
  const revision = params.get("guidance") === department ? Number(params.get("revision")) : 0;
  const [answerIndex, question, first, second, explanation] = checks[department];
  const [correct, setCorrect] = useState<boolean | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { (correct ? done : heading).current?.focus(); }, [correct]);
  return <>
    <h3 tabIndex={-1} ref={heading} className="font-semibold">{question}</h3>
    {correct !== true && [first, second].map((answer, index) =>
      <button key={answer} type="button" className={action+" mt-1 block w-full border text-left"}
        onClick={() => setCorrect(index === answerIndex)}>{answer}</button>)}
    <p role="status" className="my-2 text-sm">{correct !== null && (correct ? "Well done! " : "Try again. ") + explanation}</p>
    <p className="mb-2 text-sm">This check is for review only. For a recorded assessment, choose Practise safely in Ask Wordie.</p>
    {revision > 0 && <ReviewButton item={{ department, kind: "tour", revision }} label="Finish tour" />}
    <button ref={done} type="button" className={action+" bg-pulse-950 text-white"} onClick={finish}>{revision > 0 ? "Exit without saving" : correct ? "Finish" : "Skip check"}</button>
  </>;
}

export default function HWalkthrough({ start, close }: { start: HTMLElement; close: (resume?: HTMLElement) => void }) {
  const [target, setTarget] = useState(start);
  const [scope] = useState(() => start.closest<HTMLElement>("[data-h-tutorial]"));
  const department = departmentFor(start);
  const [checking, setChecking] = useState(false);
  const [steps, setSteps] = useState(() => visibleSteps(scope));
  const index = steps.indexOf(target);
  const panel = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = start.closest(".pulse-workspace");
    if (!root) return;
    function refresh() {
      if (!start.isConnected || (scope && !scope.hasAttribute("data-h-tutorial"))) return close();
      const current = visibleSteps(scope);
      if (!current.includes(target)) return close();
      setSteps(current);
    }
    const observer = new MutationObserver(refresh);
    observer.observe(root, { subtree:true, childList:true, attributes:true,
      attributeFilter:["open","hidden","aria-hidden","data-h-step","data-h-tutorial","class"] });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") close(target);
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", refresh);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", refresh);
    };
  }, [target, start, close, scope]);

  useLayoutEffect(() => {
    const card = panel.current;
    if (!card || checking) return;
    target.setAttribute("data-h-current", "");
    target.scrollIntoView({ block:"center", behavior:"instant" });
    const place = () => {
      const box = target.getBoundingClientRect();
      const above = box.top > window.innerHeight - box.bottom;
      card.style.top = above ? "0.75rem" : "auto";
      card.style.bottom = above ? "auto" : "0.75rem";
    }
    place();
    next.current?.focus({preventScroll:true});
    window.addEventListener("resize",place);
    return () => {
      target.removeAttribute("data-h-current");
      window.removeEventListener("resize",place);
    };
  }, [target, checking]);

  const last = index === steps.length - 1;
  function advance() {
    if (!last) setTarget(steps[index+1]);
    else if (department) setChecking(true);
    else close();
  }
  return <section ref={panel} aria-label="Walkthrough with Wordie"
    className="fixed right-3 z-50 max-h-[45dvh] w-[min(23rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-pulse-200 bg-white p-4 text-pulse-950 shadow-xl print:hidden">
    {checking && department ? <QuickCheck department={department} finish={() => close()} /> : <>
    <div aria-live="polite" aria-atomic="true">
      <p className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden className="wordie-avatar wordie-guide" /> {department ? department+" · " : "Wordie · "}Step {index+1} of {steps.length}</p>
      <p className="my-2 text-sm leading-6">{target.dataset.hStep}</p>
    </div>
    <div className="flex justify-between gap-1">
      <button type="button" className={action} onClick={() => close(target)}>Exit</button>
      <button type="button" disabled={index<=0} className={action+" ml-auto disabled:opacity-50"} onClick={()=>setTarget(steps[index-1])}>Back</button>
      <button ref={next} type="button" className={action+" bg-pulse-950 text-white"} onClick={advance}>{last ? department ? "Quick check" : "Finish" : "Next"}</button>
    </div></>}
  </section>;
}
