"use client";
import { useEffect, useRef } from "react";

/**
 * A plain "are you sure" step before something is deleted.
 * Modal dialog: focus stays inside, Escape and Cancel close it, and Cancel has focus first.
 */
export default function ConfirmDialog({ open, title, detail, confirmLabel = "Delete", onCancel, onConfirm }: {
  open: boolean;
  title: string;
  detail?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) { element.showModal(); cancel.current?.focus(); }
    if (!open && element.open) element.close();
  }, [open]);
  return <dialog ref={dialog} aria-labelledby="confirm-dialog-title" aria-describedby={detail ? "confirm-dialog-detail" : undefined}
    onCancel={event => { event.preventDefault(); onCancel(); }}
    className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-6 text-slate-950 shadow-xl backdrop:bg-slate-950/40">
    <h2 id="confirm-dialog-title" className="text-lg font-semibold">{title}</h2>
    {detail && <p id="confirm-dialog-detail" className="mt-2 text-sm text-slate-600">{detail}</p>}
    <div className="mt-6 flex justify-end gap-3">
      <button ref={cancel} type="button" onClick={onCancel} className="min-h-11 rounded-xl px-4 font-semibold text-slate-700 hover:bg-slate-100">Cancel</button>
      <button type="button" onClick={onConfirm} className="min-h-11 rounded-xl bg-red-600 px-4 font-semibold text-white hover:bg-red-700">{confirmLabel}</button>
    </div>
  </dialog>;
}
