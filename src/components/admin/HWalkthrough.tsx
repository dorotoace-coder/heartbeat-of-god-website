"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import HBible from "./HBible";

// Only authored instructions on rendered controls. Never read field values or click on behalf of a worker.
export function visibleSteps() {
  const seen = new Set<string>();
  return Array.from(document.querySelectorAll<HTMLElement>(".pulse-workspace [data-h-step]")).filter(el => {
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

export default function HWalkthrough({ start, close }: { start: HTMLElement; close: () => void }) {
  const [target, setTarget] = useState(start);
  const [steps, setSteps] = useState(visibleSteps);
  const index = steps.indexOf(target);
  const panel = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = start.closest(".pulse-workspace");
    if (!root) return;
    function refresh() {
      const current = visibleSteps();
      if (!current.includes(target)) return close();
      setSteps(current);
    }
    const observer = new MutationObserver(refresh);
    observer.observe(root, { subtree:true, childList:true, attributes:true,
      attributeFilter:["open","hidden","aria-hidden","data-h-step","class"] });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", refresh);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", refresh);
    };
  }, [target, start, close]);

  useLayoutEffect(() => {
    const card = panel.current;
    if (!card) return;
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
  }, [target]);

  const last = index === steps.length - 1;
  return <section ref={panel} aria-label="Walkthrough with H"
    className="fixed right-3 z-50 max-h-[45dvh] w-[min(23rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-pulse-200 bg-white p-4 text-pulse-950 shadow-xl print:hidden">
    <div aria-live="polite" aria-atomic="true">
      <p className="flex items-center gap-2 text-sm font-semibold"><HBible /> H · Step {index+1} of {steps.length}</p>
      <p className="my-2 text-sm leading-6">{target.dataset.hStep}</p>
    </div>
    <div className="flex justify-between gap-1">
      <button type="button" className={action} onClick={close}>Exit</button>
      <button type="button" disabled={index<=0} className={action+" ml-auto disabled:opacity-50"} onClick={()=>setTarget(steps[index-1])}>Back</button>
      <button ref={next} type="button" className={action+" bg-pulse-950 text-white"} onClick={()=>last ? close() : setTarget(steps[index+1])}>{last ? "Finish" : "Next"}</button>
    </div>
  </section>;
}
