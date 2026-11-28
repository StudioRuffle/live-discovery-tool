"use client";

import { useState } from "react";
import { formatIntroText, parseIntroText } from "@/lib/intro-text";

const fieldClass =
  "w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none";
const labelClass = "text-xs font-semibold uppercase tracking-wide text-white/45";

// Shared headline + guide text for every exercise form - shown to attendees
// above the exercise (headline large, guide text smaller beneath, same as a
// question's text + helper line). The two boxes are saved together in the
// single `intro_text` field that readIntroText() in app/facilitator/actions.ts
// reads; see lib/intro-text.ts for the format.
export function IntroTextField({ defaultValue, hintDefault }: { defaultValue?: string | null; hintDefault?: string }) {
  const initial = parseIntroText(defaultValue);
  const [title, setTitle] = useState(initial.title ?? "");
  const [body, setBody] = useState(initial.body);
  const [hint, setHint] = useState(initial.hint ?? "");
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className={labelClass}>Headline (optional)</span>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Shown large above this exercise"
          className={fieldClass}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelClass}>Guide text (optional)</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={2}
          placeholder="Smaller text beneath the headline"
          className={fieldClass}
        />
      </label>
      {hintDefault !== undefined && (
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Hint with the controls (optional)</span>
          <input
            type="text"
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder={hintDefault}
            className={fieldClass}
          />
          <span className="text-xs text-white/40">The small line attendees see while they answer. Leave empty to use the one shown.</span>
        </label>
      )}
      <input type="hidden" name="intro_text" value={formatIntroText(title, body, hint)} />
    </div>
  );
}
