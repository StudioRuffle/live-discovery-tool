"use client";

import { useState } from "react";
import { savePool } from "./pool-actions";

interface Line {
  id: string;
  text: string;
  tone?: string;
}

const fieldClass = "w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none";
const labelClass = "text-xs font-semibold uppercase tracking-wide text-white/45";

// Picks the lines a poster vote runs on: choose an earlier discovery and one of its
// written questions, tick the answers worth voting on, tidy the wording, and save.
// Lines are copied in, so editing a typo here never touches the original answer.
export function PoolBuilder({
  exerciseId,
  initialPool,
  initialSourceId,
  sources,
}: {
  exerciseId: string;
  initialPool: Line[];
  initialSourceId?: string;
  sources: { id: string; label: string }[];
}) {
  const [pool, setPool] = useState<Line[]>(initialPool);
  const [discoveryId, setDiscoveryId] = useState("");
  const [questions, setQuestions] = useState<{ id: string; text: string }[] | null>(null);
  const [questionId, setQuestionId] = useState(initialSourceId ?? "");
  const [found, setFound] = useState<Line[] | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function pickDiscovery(id: string) {
    setDiscoveryId(id);
    setQuestions(null);
    setFound(null);
    setQuestionId("");
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/facilitator/pool-source?discoveryId=${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { questions: { id: string; text: string }[] };
      setQuestions(data.questions);
      // The "one bold thing" question is the usual source, so open it straight away.
      const bold = data.questions.find((q) => /bold thing/i.test(q.text));
      if (bold) await pickQuestion(bold.id);
    } catch {
      setError("Couldn't load the questions. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pickQuestion(id: string) {
    setQuestionId(id);
    setFound(null);
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/facilitator/pool-source?exerciseId=${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { lines: Line[] };
      setFound(data.lines);
    } catch {
      setError("Couldn't load the answers. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function add(line: Line) {
    setPool((p) => (p.some((x) => x.id === line.id) ? p : [...p, line]));
    setSaved(false);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await savePool(exerciseId, pool, questionId || undefined);
      setSaved(true);
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const available = (found ?? []).filter((l) => !pool.some((p) => p.id === l.id));

  return (
    <div className="flex flex-col gap-3 rounded-xl glass-still px-4 py-4">
      <div>
        <p className="text-sm font-semibold text-white/80">Poster lines ({pool.length})</p>
        <p className="text-xs text-white/50">
          The room swipes through these as posters and picks a favourite. With none here, this stays a plain Write &amp; Vote.
        </p>
      </div>

      {pool.length > 0 && (
        <ul className="flex flex-col gap-2">
          {pool.map((l, i) => (
            <li key={l.id} className="flex items-start gap-2">
              <textarea
                aria-label={`Poster line ${i + 1}`}
                rows={2}
                value={l.text}
                onChange={(e) => {
                  setPool((p) => p.map((x) => (x.id === l.id ? { ...x, text: e.target.value } : x)));
                  setSaved(false);
                }}
                className={fieldClass}
              />
              <input
                type="text"
                aria-label={`Tone for poster line ${i + 1}`}
                placeholder="Tone"
                maxLength={24}
                value={l.tone ?? ""}
                onChange={(e) => {
                  setPool((p) => p.map((x) => (x.id === l.id ? { ...x, tone: e.target.value } : x)));
                  setSaved(false);
                }}
                className={`${fieldClass} !w-28 shrink-0`}
              />
              <button
                type="button"
                onClick={() => {
                  setPool((p) => p.filter((x) => x.id !== l.id));
                  setSaved(false);
                }}
                className="shrink-0 px-2 py-1 text-xs text-white/45 hover:text-red-300"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        <span className={labelClass}>Add lines from earlier answers</span>
        <select aria-label="Earlier discovery" value={discoveryId} onChange={(e) => void pickDiscovery(e.target.value)} className={fieldClass}>
          <option value="">Choose a pre-discovery…</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {questions && (
          <select aria-label="Question" value={questionId} onChange={(e) => void pickQuestion(e.target.value)} className={fieldClass}>
            <option value="">Choose a question…</option>
            {questions.map((q) => (
              <option key={q.id} value={q.id}>
                {q.text}
              </option>
            ))}
          </select>
        )}
        {found && available.length === 0 && <p className="text-sm text-white/50">{found.length === 0 ? "No written answers yet." : "Every answer is already in the list."}</p>}
        {available.length > 0 && (
          <ul className="flex flex-col">
            {available.map((l) => (
              <li key={l.id} className="flex items-start gap-3 border-t border-white/10 py-2 first:border-t-0">
                <p className="flex-1 text-sm text-white/80">{l.text}</p>
                <button type="button" onClick={() => add(l)} className="shrink-0 rounded-lg glass px-3 py-1 text-xs font-medium text-white">
                  Add
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          aria-label="Type a line"
          value={typed}
          placeholder="Or type a line of your own"
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            // Enter adds the line; it must not save the question form this sits inside.
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (!typed.trim()) return;
            add({ id: `own-${Date.now().toString(36)}`, text: typed.trim() });
            setTyped("");
          }}
          className={fieldClass}
        />
        <button
          type="button"
          disabled={!typed.trim()}
          onClick={() => {
            add({ id: `own-${Date.now().toString(36)}`, text: typed.trim() });
            setTyped("");
          }}
          className="shrink-0 rounded-xl glass px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Add
        </button>
      </div>

      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={busy || saved} className="rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50">
          {saved ? "Saved" : "Save lines"}
        </button>
        {!saved && <span className="text-xs text-white/50">Not saved yet</span>}
      </div>
    </div>
  );
}
