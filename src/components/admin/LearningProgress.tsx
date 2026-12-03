"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { JourneyState } from "@/lib/journey/types";

export default function LearningProgress() {
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("learning_journey_state");
    if (error) setMessage("Your progress summary could not load.");
    else { setJourney(data); setMessage(""); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  if (!journey?.courses?.length) return message ? <p role="status">{message} <button className="underline" onClick={() => void load()}>Try again</button></p> : null;
  return <section className="space-y-3 rounded-2xl border border-purple-100 bg-white p-5">
    <h2 className="text-lg font-semibold">My learning progress</h2>
    {journey.courses.map(course => <div key={course.id} className="space-y-2 rounded-xl bg-purple-50 p-4">
      <Link className="inline-flex min-h-11 items-center font-semibold underline" href={"/admin?view=training&course="+encodeURIComponent(course.id)}>{course.title}</Link>
      <progress aria-label={course.title+" reading progress"} max={Math.max(course.lessons,1)} value={Math.min(course.read,course.lessons)} className="block w-full accent-purple-800" />
      <p className="text-sm">{course.read} of {course.lessons} lessons recorded · {course.approved ? "Course approved — congratulations!" : course.quiz_passed && course.read>=course.lessons ? "Ready for your leader’s assessment" : "Continue learning"}</p>
      {course.email_status && <p className="text-xs text-slate-600">{course.email_status==="sent" ? "Your training update was sent. Check your inbox and spam folder." :
        ["queued","claimed"].includes(course.email_status) ? "Your training email is waiting for delivery." :
        course.email_status==="failed" ? "Your email needs a delivery check. Your result is saved here." : "Email delivery cancelled."}</p>}
    </div>)}
    <p className="text-xs text-slate-600">Manage training-result emails in My welcome &amp; journey.</p>
  </section>;
}
