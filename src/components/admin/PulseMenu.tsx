"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import type { MenuEntry } from "@/lib/pulse/menu";

const row = "flex min-h-12 w-full items-center rounded-xl px-4 text-left text-base font-medium text-purple-950 underline-offset-4 hover:underline";

/** One sheet listing only what this worker can open. A modal dialog keeps focus inside and closes on Escape. */
export default function PulseMenu({ open, onClose, entries, onAction, status }: {
  open: boolean;
  onClose: () => void;
  entries: MenuEntry[];
  onAction: (entry: MenuEntry) => void;
  status?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  const groups = (["work", "personal", "account"] as const).map(group => entries.filter(entry => entry.group === group)).filter(list => list.length);
  return <dialog ref={dialog} aria-labelledby="pulse-menu-title" onClose={onClose}
    onClick={event => { if (event.target === dialog.current) onClose(); }}
    className="pulse-menu fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-white p-0 text-slate-950 backdrop:bg-purple-950/30 sm:left-auto sm:w-96 sm:border-l sm:border-purple-100">
    <div className="flex min-h-full flex-col px-4 pb-8 pt-4">
      <div className="flex items-center justify-between gap-3 px-2">
        <h2 id="pulse-menu-title" className="text-lg font-semibold text-purple-950">Menu</h2>
        <button type="button" onClick={onClose} className="min-h-11 min-w-11 rounded-xl px-3 font-semibold text-purple-950 underline-offset-4 hover:underline">Close</button>
      </div>
      {status && <p role="alert" className="mx-2 mt-3 rounded-xl bg-purple-50 p-3 text-sm text-purple-950">{status}</p>}
      <nav aria-label="Pulse OS menu" className="mt-4 space-y-4">
        {groups.map((list, index) => <ul key={index} className={index ? "border-t border-purple-100 pt-4" : ""}>
          {list.map(entry => <li key={entry.id}>
            {entry.href && !entry.action
              ? <Link href={entry.href} onClick={onClose} className={row}>{entry.label}</Link>
              : <button type="button" onClick={() => onAction(entry)} className={row}>{entry.label}</button>}
          </li>)}
        </ul>)}
      </nav>
    </div>
  </dialog>;
}
