"use client";

import { useState } from "react";

// A section's supporting points, hidden until the reader asks for them. When
// printed or saved as a PDF, the page shows whatever is open on screen.
export function ProofPoints({ points }: { points: string[] }) {
  const [open, setOpen] = useState(false);
  if (points.length === 0) return null;
  return (
    <div className="no-print border-t border-(--hair) pt-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="no-print flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-(color:--fg55) transition hover:text-(color:--fg)"
      >
        <svg viewBox="0 0 12 12" className={`h-3 w-3 text-brand transition-transform ${open ? "rotate-90" : ""}`} fill="currentColor" aria-hidden="true">
          <path d="M3 1l6 5-6 5z" />
        </svg>
        {open ? "Hide proof points" : `Show proof points (${points.length})`}
      </button>
      {open && (
        <ul className="mt-5 flex flex-col gap-4">
          {points.map((point, i) => (
            <li key={i} className="flex gap-4 leading-relaxed text-(color:--fg80)">
              <span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
