"use client";
// Magic UI (MIT), adapted to readable compact Scripture rather than a 200vh demo.
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { cn } from "@/lib/cn";
import { useMotionAllowed } from "@/lib/useMotionAllowed";
export function TextReveal({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 95%", "end 55%"] });
  const words = children.split(/\s+/);
  return <div ref={ref} className={cn("relative", className)} data-motion="verse">
    {!allowed ? children : <>
      <span className="sr-only">{children}</span>
      <span aria-hidden>{words.map((word, index) => <Word key={index} word={word} progress={scrollYProgress} range={[index / words.length, (index + 1) / words.length]} />)}</span>
    </>}
  </div>;
}
function Word({ word, progress, range }: { word: string; progress: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(progress, range, [0.28, 1]);
  return <><motion.span style={{ opacity }} className="inline-block">{word}</motion.span>{" "}</>;
}
