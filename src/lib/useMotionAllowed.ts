"use client";
import { useSyncExternalStore } from "react";
const query = "(prefers-reduced-motion: reduce)";
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
/** SSR and the first hydrated frame are static; never hide content for reduced motion. */
export function useMotionAllowed() {
  return useSyncExternalStore(subscribe, () => !window.matchMedia(query).matches, () => false);
}
