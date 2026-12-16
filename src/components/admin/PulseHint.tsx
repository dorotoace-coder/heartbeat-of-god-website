"use client";

import { Popover } from "@base-ui/react/popover";
import { Info } from "lucide-react";

/** Keep this beside the relevant control, inside the same permission boundary. */
export default function PulseHint({ label, children }: { label: string; children: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        aria-label={`Help with ${label}`}
        data-h-step={children}
        openOnHover
        closeDelay={150}
        className="print:hidden inline-flex size-11 shrink-0 items-center justify-center text-pulse-700 hover:text-pulse-950 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pulse-700"
      >
        <Info className="rounded-full bg-white" size={18} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" sideOffset={4} collisionPadding={12} className="z-[110]">
          <Popover.Popup className="max-h-[var(--available-height)] w-72 max-w-[calc(100vw-2rem)] overflow-auto rounded-2xl border border-pulse-200 bg-white p-4 text-sm leading-6 text-slate-800 shadow-lg">
            <Popover.Title className="font-semibold text-pulse-950">{label}</Popover.Title>
            <Popover.Description>{children}</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
