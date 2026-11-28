"use client";

import { useEffect, useState } from "react";

// Earlier answers, anonymous, drifting gently on screen while the room writes its own.
// Each card bobs at its own pace; with reduced motion they simply sit still.
export function ReferenceLines({ exerciseId, heading }: { exerciseId: string; heading?: string }) {
  const [lines, setLines] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/facilitator/reference-answers/${exerciseId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { lines: [] }))
      .then((d: { lines: string[] }) => {
        if (!cancelled) setLines(d.lines);
      })
      .catch(() => {
        if (!cancelled) setLines([]);
      });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  if (!lines || lines.length === 0) return null;
  const shown = lines.slice(0, 8);
  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-base font-semibold uppercase tracking-[0.16em] text-white/45">{heading ?? "What you said before"}</p>
      <ul className="flex flex-wrap justify-center gap-3">
        {shown.map((line, i) => (
          <li
            key={`${i}-${line.slice(0, 12)}`}
            className="float-card max-w-xs rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-lg leading-snug text-white/90"
            style={{ animationDelay: `${(i % 5) * -1.3}s`, animationDuration: `${6 + (i % 4) * 1.5}s` }}
          >
            &ldquo;{line}&rdquo;
          </li>
        ))}
      </ul>
    </div>
  );
}
