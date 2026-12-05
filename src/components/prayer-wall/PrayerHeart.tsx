"use client";
import dynamic from "next/dynamic";
import Image from "next/image";
import type { LordIconProps } from "@lordicon/react";
const Player = dynamic<LordIconProps>(() => import("@lordicon/react").then(m => m.LordIcon), { ssr: false });
export default function PrayerHeart({ onReady }: { onReady: LordIconProps["onReady"] }) {
  return <Player src="/icons/lordicon/heart.json" onReady={onReady} currentColor style={{ width: 20, height: 20 }}>
    <Image src="/icons/lordicon/heart.svg" alt="" width={20} height={20} />
  </Player>;
}
