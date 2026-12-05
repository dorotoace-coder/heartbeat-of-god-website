"use client";
// Magic UI (MIT), adapted to retain every real request and its original order.
import { Children, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { useMotionAllowed } from "@/lib/useMotionAllowed";
export function AnimatedList({ children, className }: { children: ReactNode; className?: string }) {
  const allowed = useMotionAllowed();
  const items = Children.toArray(children);
  return <ul className={cn("grid gap-6 md:grid-cols-2 lg:grid-cols-3", className)} data-motion="prayers">
    <AnimatePresence initial={false}>{items.map(item => <motion.li key={(item as { key: string }).key}
      initial={allowed ? { opacity: 0, y: 14 } : false}
      animate={{ opacity: 1, y: 0 }} exit={allowed ? { opacity: 0, y: -8 } : undefined}
      transition={{ duration: allowed ? 0.3 : 0 }} layout={allowed} className="h-fit">
      {item}
    </motion.li>)}</AnimatePresence>
  </ul>;
}
