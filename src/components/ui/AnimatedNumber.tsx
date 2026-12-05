"use client";
import Counter from "./rolling-counter/Counter";
/** Presentation only: no polling, arithmetic or changes to the stored value. */
export default function AnimatedNumber({ value, minDigits = 1, intro = true }: { value: number; minDigits?: number; intro?: boolean }) {
  if (!Number.isFinite(value)) return <span>—</span>;
  return <Counter value={value} minDigits={minDigits} intro={intro} fontSize="inherit" motionBlur={false} duration={0.55} bounce={0.1} stagger={0.025} fade={0.12} />;
}
