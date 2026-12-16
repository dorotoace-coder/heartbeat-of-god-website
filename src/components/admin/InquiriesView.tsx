"use client";

import PulseHint from "./PulseHint";
import { useState, useEffect, useCallback } from "react";
import { Inbox, Phone, Mail, Lock, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Inquiry } from "@/lib/types";
import { displayLabel, inquiryStatusLabels, inquiryTypeLabels } from "@/lib/pulse/labels";

const FILTERS = ["All", "Prayer Request", "First-Timer Card", "General Inquiry", "Testimony Submission", "Department Application", "Event Registration", "ILPC 2027 Interest", "Media/Sound Inquiry"];
const STATUSES: Inquiry["status"][] = ["pending", "reviewed", "contacted"];

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400",
  reviewed: "bg-pulse-100 dark:bg-pulse-900/40 text-pulse-800 dark:text-pulse-400",
  contacted: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400",
};

export function InquiriesView() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState("All");
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});

  const fetchInquiries = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const { data, error } = await supabase
        .from("inquiries")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setInquiries((data as Inquiry[]) || []);
    } catch (err) {
      console.error("Failed to load inquiries:", err);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load is deferred a microtask so setState isn't called synchronously in the effect body (react-hooks/set-state-in-effect).
  useEffect(() => { queueMicrotask(() => { void fetchInquiries(); }); }, [fetchInquiries]);

  const updateStatus = async (id: string, previous: string, status: Inquiry["status"]) => {
    setInquiries((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
    setSaving((prev) => ({ ...prev, [id]: true }));
    setSaveErrors((prev) => ({ ...prev, [id]: "" }));
    let message = "";
    try {
      // Ask for the changed row back: a refused update returns no error, just no row.
      const { data, error, status: httpStatus } = await supabase.from("inquiries").update({ status }).eq("id", id).select("id,status");
      if (error) message = httpStatus === 0 ? "Status not saved. Check your connection and try again." : "Status not saved. Check your access and try again.";
      else if (data?.length !== 1 || data[0].status !== status) message = "Status not saved. You may not have permission to change it.";
    } catch { message = "Status not saved. Check your connection and try again."; }
    if (message) {
      setInquiries((prev) => prev.map((i) => (i.id === id && i.status === status ? { ...i, status: previous as Inquiry["status"] } : i)));
      setSaveErrors((prev) => ({ ...prev, [id]: message }));
    }
    setSaving((prev) => ({ ...prev, [id]: false }));
  };

  const visible = filter === "All" ? inquiries : inquiries.filter((i) => i.type === filter);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div>
        <div className="flex min-w-0 items-center gap-1">
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 italic flex items-center gap-2">
            <Inbox className="text-pulse-700" size={24} />
            Inbox
          </h1>
          <PulseHint label="Inbox">Review the request and its status before following up. Keep private details out of public replies.</PulseHint>
        </div>
        <p className="text-sm text-slate-500">Website messages: prayer requests, newcomer cards and connect forms.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button data-h-step="Choose a request type to narrow the list."
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
              filter === f
                ? "bg-pulse-700 text-white shadow-sm"
                : "bg-white dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
            }`}
          >
            {f === "All" ? "All" : displayLabel(f, inquiryTypeLabels)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 animate-pulse">
              <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4 mb-3" />
              <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : loadFailed ? (
        <div role="alert" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <p className="font-medium text-red-700">The inbox could not load.</p>
          <button type="button" onClick={() => void fetchInquiries()} className="mt-3 min-h-11 rounded-lg border px-4 font-semibold">Try again</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <p className="text-slate-400 font-medium">No messages here.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((inq) => (
            <div key={inq.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-2 flex-1 min-w-[240px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-500">
                      {displayLabel(inq.type, inquiryTypeLabels)}
                    </span>
                    {inq.category && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-500">
                        {inq.category}
                      </span>
                    )}
                    {inq.confidential && (
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-800 text-white">
                        <Lock size={10} /> Confidential · Lead Pastor only
                      </span>
                    )}
                    <span className="text-xs text-slate-400">
                      {new Date(inq.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">{inq.full_name}</h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="flex items-center gap-1.5"><Mail size={12} />{inq.email}</span>
                    {inq.phone && <span className="flex items-center gap-1.5"><Phone size={12} />{inq.phone}</span>}
                    {inq.area && <span>Area: {inq.area}</span>}
                    {inq.visit_type && <span>Visit: {inq.visit_type}</span>}
                    {inq.invited_by && <span>Invited by: {inq.invited_by}</span>}
                  </div>
                  {(inq.message || inq.prayer_need) && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {inq.message || inq.prayer_need}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1">
                  <div className="relative">
                    <select data-h-step="Update the status to reflect the action already taken."
                      aria-label={`Status for ${inq.full_name}`}
                      value={inq.status}
                      disabled={!!saving[inq.id]}
                      onChange={(e) => updateStatus(inq.id, inq.status, e.target.value as Inquiry["status"])}
                      className={`appearance-none pl-3 pr-8 py-1.5 min-h-11 rounded-lg text-xs font-bold uppercase tracking-wide cursor-pointer focus:outline-none disabled:opacity-60 ${STATUS_STYLES[inq.status] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                    >
                      {!STATUSES.includes(inq.status) && <option value={inq.status} disabled>{displayLabel(inq.status, inquiryStatusLabels) || "No status"}</option>}
                      {STATUSES.map((s) => <option key={s} value={s}>{displayLabel(s, inquiryStatusLabels)}</option>)}
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                  </div>
                  {saving[inq.id] && <p role="status" className="text-xs text-slate-500">Saving…</p>}
                  {saveErrors[inq.id] && <p role="alert" className="max-w-56 text-right text-xs text-red-700 dark:text-red-400">{saveErrors[inq.id]}</p>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
