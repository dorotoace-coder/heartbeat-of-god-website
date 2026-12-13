"use client";

import { useEffect, useState } from "react";

type Photo = { src: string; alt: string; caption: string };

/** Photos that cross-fade softly. Respects reduced motion (no auto-advance). */
export default function PhotoFade({ photos, interval = 6000 }: { photos: Photo[]; interval?: number }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (photos.length < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % photos.length), interval);
    return () => window.clearInterval(id);
  }, [photos.length, paused, interval]);

  return (
    <figure
      className="overflow-hidden rounded-2xl border border-purple-200 bg-[#EEE9F5]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative aspect-[4/3] w-full">
        {photos.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={p.src}
            src={p.src}
            alt={p.alt}
            aria-hidden={i !== index}
            loading={i === 0 ? "eager" : "lazy"}
            className={`absolute inset-0 h-full w-full object-cover object-[center_15%] transition-opacity duration-[1400ms] ease-in-out motion-reduce:transition-none ${
              i === index ? "opacity-100" : "opacity-0"
            }`}
          />
        ))}
      </div>
      <figcaption className="flex items-center justify-between gap-4 bg-white px-5 py-3 text-sm text-slate-600">
        <span aria-live="polite">{photos[index].caption}</span>
        {photos.length > 1 && (
          <span className="flex shrink-0 gap-1">
            {photos.map((p, i) => (
              <button
                key={p.src}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1} of ${photos.length}`}
                aria-current={i === index}
                className="flex h-11 w-7 cursor-pointer items-center justify-center"
              >
                <span
                  className={`block h-2 rounded-full transition-all duration-300 ${
                    i === index ? "w-5 bg-[#4A2C72]" : "w-2 bg-[#E0D7EC] hover:bg-[#B9A8D3]"
                  }`}
                />
              </button>
            ))}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
