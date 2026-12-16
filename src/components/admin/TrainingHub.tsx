"use client";

import { PunctualityLesson } from "./WorkerArrivals";
import PulseHint from "./PulseHint";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import LearningProgress from "./LearningProgress";
import ShareTraining from "./ShareTraining";
import { supabase } from "@/lib/supabase";
import {
  hydrateModule,
  contentProblems,
  type ModuleRow,
  type LearnerRow,
  type ProgressRow,
  type EnrolmentRow,
} from "@/lib/training/content";
import { useAccessFlags } from "@/lib/people/useAccessFlags";
import { ReviewButton } from "./WorkerGuidance";
import TrainingReader from "./TrainingReader";
import TrainingEditor from "./TrainingEditor";
import TrainingManagement from "./TrainingManagement";
import FormationPlan from "./FormationPlan";
import WorkerCheckin from "./WorkerCheckin";
import FormationRecords from "./FormationRecords";
import { BookOpen, ArrowUpRight, Search } from "lucide-react";
import { trainingCatalogue } from "@/lib/training/catalogue";

export default function TrainingHub() {
  const { leadPastor } = useAccessFlags();
  const router = useRouter();
  const params = useSearchParams();
  const guidance = params.get("guidance");
  const requested = params.get("course") ?? "";
  const [rows, setRows] = useState<ModuleRow[]>([]);
  const [learners, setLearners] = useState<LearnerRow[]>([]);
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [enrolments, setEnrolments] = useState<EnrolmentRow[]>([]);
  const [editors, setEditors] = useState<string[]>([]);
  const [userId, setUserId] = useState("");
  const [isPastor, setIsPastor] = useState(false);
  const [libraryReady, setLibraryReady] = useState(false);
  const [status, setStatus] = useState("Opening the training library…");
  const [editing, setEditing] = useState(false);
  const [assistedLearnerId, setAssistedLearnerId] = useState("");
  const load = useCallback(async () => {
    setLibraryReady(false);
    const clearLibrary = () => { setRows([]); setLearners([]); setProgress([]); setEnrolments([]); setEditors([]); setIsPastor(false); };
    const identity = await supabase.auth.getUser();
    if (!identity.data.user) {
      clearLibrary(); setUserId("");
      setStatus(
        "Sign in with your existing Pulse OS account to open training.",
      );
      return;
    }
    setUserId(identity.data.user.id);
    const access = await supabase.rpc("training_access");
    if (access.error) {
      clearLibrary();
      setStatus(
        "Training isn’t set up yet. Ask your administrator.",
      );
      return;
    }
    if (!access.data?.allowed) {
      clearLibrary();
      setLibraryReady(true);
      setStatus("Your enrolment is waiting for a leader to assign a course.");
      return;
    }
    setIsPastor(Boolean(access.data.pastor));
    const [library, people, records, assignments, editorRows] =
      await Promise.all([
        supabase
          .from("training_modules")
          .select("*")
          .order("revision", { ascending: false }),
        supabase.from("training_learners").select("*"),
        supabase.from("training_progress").select("*"),
        supabase.from("training_enrolments").select("*"),
        supabase
          .from("training_editors")
          .select("module_id")
          .eq("user_id", identity.data.user.id),
      ]);
    if (
      [library, people, records, assignments, editorRows].some((r) => r.error)
    ) {
      clearLibrary();
      setStatus("Training could not load. Check your connection and retry.");
      return;
    }
    setLibraryReady(true);
    setRows(library.data ?? []);
    setLearners(people.data ?? []);
    setProgress(records.data ?? []);
    setEnrolments(assignments.data ?? []);
    setEditors((editorRows.data ?? []).map((r) => r.module_id));
    setStatus(
      library.data?.length ? "" : "No lessons yet. Published lessons will appear here.",
    );
  }, []);
  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(initialLoad);
  }, [load]);
  const [query, setQuery] = useState("");
  function setSelected(id: string) {
    const query = new URLSearchParams({ view: "training", course: id });
    router.replace("/admin?" + query.toString(), { scroll: false });
  }
  const available = trainingCatalogue.filter(m => isPastor || editors.includes(m.id) || rows.some(row => row.id === m.id));
  const activeModule = requested ? available.find(m => m.id === requested) : available[0];
  const selected = activeModule?.id ?? "";
  const candidateRows = rows.filter((r) => r.id === selected);
  const row = editing
    ? (candidateRows.find(
        (r) => r.status === "draft" || r.status === "in_review",
      ) ?? candidateRows[0])
    : (candidateRows.find((r) => r.status === "published") ?? candidateRows[0]);
  const course =
    row && contentProblems(row.content).length === 0
      ? hydrateModule(row)
      : undefined;
  const ownLearner = learners.find((l) => l.user_id === userId);
  const ownEnrolment =
    ownLearner &&
    enrolments.find(
      (e) => e.learner_id === ownLearner.id && e.module_id === selected,
    );
  const canEdit = isPastor || editors.includes(selected);
  const canReview =
    isPastor ||
    enrolments.some(
      (e) => e.reviewer_id === userId && e.module_id === selected,
    );
  const assistedLearners = learners.filter(
    (l) =>
      !l.user_id &&
      enrolments.some(
        (e) =>
          e.learner_id === l.id &&
          e.module_id === selected &&
          (isPastor || e.reviewer_id === userId),
      ),
  );
  const recordingLearner =
    assistedLearners.find((l) => l.id === assistedLearnerId) ??
    (ownEnrolment ? ownLearner : undefined);
  const filtered = available.filter((m) =>
    `${m.title} ${m.summary}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section
      aria-labelledby="training-title"
      className="space-y-7 text-slate-950"
    >
      <Link href="/admin?view=help" className="inline-flex min-h-11 items-center rounded-xl border border-pulse-200 bg-white px-4 text-sm font-semibold text-pulse-950">Help →</Link>
      {isPastor && <FormationPlan />}
      {isPastor && <WorkerCheckin learners={learners} />}
      {userId && <FormationRecords learners={learners} isPastor={isPastor} canApprove={leadPastor === true} userId={userId} />}
      <header><div className="flex min-w-0 items-center gap-1">
  <h1 id="training-title" className="font-serif text-3xl">My training</h1>
  <PulseHint label="My training">Choose a course and open Lessons. If a course is missing, ask your leader to check publication and enrolment.</PulseHint>
</div>
        {status && <p role="status" className="mt-3">{status} <button type="button" className="underline" onClick={() => void load()}>Check again</button></p>}
      </header>
      {libraryReady && (isPastor || ownLearner?.active) && <PunctualityLesson preview={!ownLearner?.active} />}
      {libraryReady && requested && !activeModule && <div role="status" className="rounded-xl border bg-white p-5">
        <p>You can’t open this course yet. It may not be published, or your leader has not assigned it.</p>
        <button type="button" className="mt-3 min-h-11 underline" onClick={() => router.replace("/admin?view=training")}>Open my training</button>
      </div>}
      <LearningProgress key={progress.map(item => [item.module_id,item.revision,item.read_lesson_ids.length,item.quiz_passed,item.quiz_attempts,item.approved_at].join(":")).join(",")} />
      {activeModule && <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="block rounded-2xl border border-pulse-100 bg-white p-4 text-sm font-semibold lg:hidden">
          Choose your training
          <select data-h-task="course" data-h-step="Choose the course you want to study. Only courses available to you appear."
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setEditing(false);
              setAssistedLearnerId("");
            }}
            className="mt-2 min-h-12 w-full rounded-xl border border-pulse-200 p-3 text-base"
          >
            {available.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        <aside className="hidden min-w-0 rounded-3xl border border-pulse-100 bg-white p-5 lg:block">
          <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Search training</span>
            <input data-h-task="course" data-h-step="Search by course title and choose a result from the list below."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search courses"
              className="min-w-0 w-full bg-transparent outline-none focus:ring-2 focus:ring-pulse-500"
            />
          </label>
          <nav aria-label="Courses" className="mt-4 space-y-1">
            {filtered.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setSelected(m.id);
                  setEditing(false);
                  setAssistedLearnerId("");
                }}
                aria-current={selected === m.id ? "page" : undefined}
                className={`flex min-h-12 w-full items-center justify-between rounded-xl px-4 py-3 text-left text-sm font-medium ${selected === m.id ? "bg-pulse-100 text-pulse-950" : "hover:bg-slate-50"}`}
              >
                {m.title}
                <ArrowUpRight size={16} aria-hidden="true" />
              </button>
            ))}
          </nav>
          {!filtered.length && (
            <p className="p-4 text-sm text-slate-600">
              No courses match that search.
            </p>
          )}
        </aside>
        <article className="min-w-0 rounded-3xl border border-pulse-100 bg-white p-7 sm:p-10">
          {canReview && assistedLearners.length > 0 && (
            <label className="mb-5 block text-sm font-medium">
              In-person learner register
              <select
                className="mt-2 min-h-11 w-full rounded-xl border p-3"
                value={assistedLearnerId}
                onChange={(e) => setAssistedLearnerId(e.target.value)}
              >
                <option value="">Just me (reading only)</option>
                {assistedLearners.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.display_name}
                  </option>
                ))}
              </select>
              <span className="mt-2 block font-normal text-slate-600">
                Record the participant’s actual reading, teaching and answers.
                The leader’s identity is retained in the audit trail.
              </span>
            </label>
          )}
          {course && <ShareTraining key={selected} moduleId={selected} title={course.title} />}
          {canEdit && course && (
            <button
              onClick={() => setEditing((v) => !v)}
              className="mb-5 min-h-11 rounded-xl border px-4 text-sm"
            >
              {editing ? "Read course" : "Edit course"}
            </button>
          )}
          {course ? (
            editing && canEdit && row ? (
              <TrainingEditor
                key={`${row.id}-${row.revision}-${row.updated_at}`}
                row={row}
                isPastor={leadPastor === true}
                onSaved={() => void load()}
              />
            ) : (
              <>
                <TrainingReader
                  key={`${course.id}-${course.revision}-${recordingLearner?.id ?? "reader"}`}
                  course={course}
                  canSeeTeacherGuide={canEdit || canReview}
                  learner={recordingLearner}
                  progress={progress.find(
                    (p) =>
                      p.learner_id === recordingLearner?.id &&
                      p.module_id === course.id &&
                      p.revision === course.revision,
                  )}
                  onSaved={() => void load()}
                />
                {row?.status === "published" && guidance && requested === row.id &&
                  Number(params.get("revision")) === row.revision &&
                  <ReviewButton item={{ department: guidance, kind: "course", revision: row.revision }} label="Mark reviewed" />}
              </>
            )
          ) : (
            <>
              <div className="flex items-center justify-between gap-4">
                <BookOpen
                  className="text-pulse-700"
                  size={32}
                  aria-hidden="true"
                />
                <span className="rounded-full bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Awaiting curriculum
                </span>
              </div>
              <p className="mt-8 text-xs font-semibold uppercase tracking-widest text-pulse-700">
                {activeModule.track}
              </p>
              <h2 className="mt-3 text-3xl font-semibold">
                {activeModule.title}
              </h2>
              <p className="mt-4 text-lg leading-relaxed text-slate-600">
                {activeModule.summary}
              </p>
            </>
          )}
          {(canReview || isPastor) && (
            <TrainingManagement
              course={course}
              learners={learners}
              enrolments={enrolments}
              progress={progress}
              isPastor={isPastor}
              userId={userId}
              onSaved={() => void load()}
            />
          )}
        </article>
      </div>}
    </section>
  );
}
