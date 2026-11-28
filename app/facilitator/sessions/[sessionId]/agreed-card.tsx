"use client";

import { useState } from "react";
import { saveAgreed } from "./moments-actions";

// The close of each block in Present: type the sentence the room agreed, lock it in,
// and it stays big on screen. Saved so it can feed the strategy later.
export function AgreedCard({ exerciseId, label, initial }: { exerciseId: string; label: string; initial: string }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function lockIn() {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      await saveAgreed(exerciseId, text);
      setSaved(text);
      setEditing(false);
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 py-6">
      <div>
        <p className="mb-3 text-base font-semibold uppercase tracking-[0.16em] text-brand">Agree it</p>
        <h3 className="headline text-5xl leading-[1.1] text-balance">{label || "What did the room agree?"}</h3>
      </div>

      {editing ? (
        <div className="flex flex-col gap-4">
          <label htmlFor={`agreed-${exerciseId}`} className="text-2xl text-white/60">
            In one sentence, what did the room agree?
          </label>
          <textarea
            id={`agreed-${exerciseId}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            className="w-full rounded-2xl glass-field px-5 py-4 text-3xl leading-snug text-white outline-none"
          />
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={lockIn}
              disabled={busy || !draft.trim()}
              className="rounded-xl glass-btn px-6 py-3 text-xl font-medium disabled:opacity-50"
            >
              {busy ? "Saving…" : "Lock it in"}
            </button>
            {saved && (
              <button type="button" onClick={() => { setDraft(saved); setEditing(false); }} className="text-lg text-white/55 hover:text-white">
                Cancel
              </button>
            )}
            {error && <span className="text-lg text-red-300">{error}</span>}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-4">
          <p className="reveal-pop rounded-3xl border-2 border-brand bg-brand/15 px-8 py-8 font-display text-5xl leading-tight text-balance">{saved}</p>
          <button type="button" onClick={() => setEditing(true)} className="text-lg text-white/55 hover:text-white">
            Edit
          </button>
        </div>
      )}
    </div>
  );
}
