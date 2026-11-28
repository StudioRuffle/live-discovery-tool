"use client";

import { useState } from "react";
import { Reveal } from "./reveal";

// A sample answer tucked behind a small tap target so the question stays
// short (especially on a phone) but anyone unsure what "specific" means can
// see the shape of a good answer. Opens as a quoted block.
export function QuestionExample({ text }: { text?: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div className="mt-2 flex w-full flex-col items-center">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 glass rounded-xl px-4 py-2 text-xs font-semibold text-white/85 hover:text-white motion-safe:active:scale-[0.97]"
      >
        {open ? "Hide example" : "See an example"}
        <svg
          viewBox="0 0 12 12"
          width="10"
          height="10"
          aria-hidden="true"
          className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        >
          <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <Reveal gap={8}>
          <figure className="mt-2 w-full glass-still rounded-2xl border-l-2 border-l-brand/70 px-4 py-3 text-left">
            <blockquote className="text-sm italic leading-relaxed text-white/80">{text}</blockquote>
          </figure>
        </Reveal>
      )}
    </div>
  );
}
