"use client";

import { useState } from "react";

// The "why" notes people left beside an answer, folded behind a button so a busy room doesn't bury the result.
// Shared by every results screen that can carry comments (moments, choices, pairs, reactions).

export interface CommentItem {
  id: string;
  text: string;
  // Shown before the comment when supplied (a name, once names are switched on).
  author?: string;
}

export function CommentsToggle({ comments, large = true }: { comments: CommentItem[]; large?: boolean }) {
  const [open, setOpen] = useState(false);
  if (comments.length === 0) return null;
  return (
    <div className="flex flex-col gap-4 border-t border-white/10 pt-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="glass self-start rounded-xl px-6 py-3 text-2xl text-white/85 hover:text-white"
      >
        {open ? "Hide comments" : `Show comments (${comments.length})`}
      </button>
      {open && (
        <ul className={`flex flex-col gap-4 leading-snug text-white/90 ${large ? "text-3xl" : "text-2xl"}`}>
          {comments.map((c) => (
            <li key={c.id}>
              {c.author && <span className="text-white/45">{c.author}: </span>}
              &ldquo;{c.text}&rdquo;
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
