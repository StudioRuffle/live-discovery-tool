"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { submitWithRetry } from "@/lib/submit-with-retry";
import type {
  Exercise,
  QuestionnaireAnswer,
  QuestionnaireConfig,
  QuestionnaireQuestion,
  QuestionnaireRankItem,
  QuestionnaireWordGroup,
} from "@/lib/types";

interface StoredAttendee {
  id: string;
  name: string;
}

// A question's in-progress answer state. Which fields are used depends on
// the question kind - see serializeAnswer / isComplete.
interface Draft {
  value?: string | number;
  note?: string;
  rows?: Record<string, number>;
  order?: string[];
  fills?: string[][]; // kind "fill" - [sentenceIndex][blankIndex]
  words?: Record<string, string[]>; // kind "wordbank" - groupId -> chosen words
}

// Same key format as app/join/[sessionId]/attendee-flow.tsx, so a person
// who fills this out and later opens the live join link on the same
// device is recognized under the same name - but progress is tracked
// under a separate key, so finishing this never marks live exercises done
// or vice versa.
function attendeeKey(sessionId: string) {
  return `dt_attendee_${sessionId}`;
}
function progressKey(sessionId: string, attendeeId: string) {
  return `dt_qprogress_${sessionId}_${attendeeId}`;
}
// Unsent answers, so a refresh mid-form doesn't lose everything.
function draftKey(sessionId: string, attendeeId: string, exerciseId: string) {
  return `dt_qdraft_${sessionId}_${attendeeId}_${exerciseId}`;
}

function loadAttendee(sessionId: string): StoredAttendee | null {
  try {
    const raw = localStorage.getItem(attendeeKey(sessionId));
    return raw ? (JSON.parse(raw) as StoredAttendee) : null;
  } catch {
    return null;
  }
}

function loadDone(sessionId: string, attendeeId: string): string[] {
  try {
    const raw = localStorage.getItem(progressKey(sessionId, attendeeId));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function scaleNumbers(q: QuestionnaireQuestion): number[] {
  const min = q.scaleMin ?? 1;
  const max = q.scaleMax ?? 5;
  return Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
}

// A "fill" question is a `template` string with `___` marking each blank,
// filled in `count` times. Splitting on `___` gives the literal text
// segments; there is one blank between each adjacent pair.
function fillShape(q: QuestionnaireQuestion) {
  const parts = (q.template ?? "").split("___");
  return { parts, blanks: Math.max(0, parts.length - 1), count: Math.max(1, q.count ?? 1) };
}

// Width for blank `i` of a fill question: per-blank `blankWidths` wins,
// then the whole-question `blankWidth`, then "sm" (a single word).
function blankSize(q: QuestionnaireQuestion, i: number): "sm" | "lg" {
  return q.blankWidths?.[i] ?? q.blankWidth ?? "sm";
}

function isComplete(q: QuestionnaireQuestion, d: Draft | undefined): boolean {
  switch (q.kind ?? "text") {
    case "choice":
      return typeof d?.value === "string" && d.value.length > 0;
    case "scale":
      return typeof d?.value === "number";
    case "scales":
      return (q.rows ?? []).every((r) => typeof d?.rows?.[r.id] === "number");
    case "ranking":
      return (d?.order?.length ?? 0) === (q.items?.length ?? 0) && (q.items?.length ?? 0) > 0;
    case "fill": {
      const { blanks } = fillShape(q);
      if (blanks === 0) return true;
      // Only the first sentence is required; extra copies are optional.
      for (let b = 0; b < blanks; b++) {
        if (!d?.fills?.[0]?.[b]?.trim()) return false;
      }
      return true;
    }
    case "wordbank": {
      const groups = q.wordGroups ?? [];
      return groups.length > 0 && (d?.words?.[groups[0].id]?.length ?? 0) >= 1;
    }
    default:
      return typeof d?.value === "string" && d.value.trim().length > 0;
  }
}

function serializeAnswer(q: QuestionnaireQuestion, d: Draft): QuestionnaireAnswer {
  const kind = q.kind ?? "text";
  const base = { questionId: q.id, kind };

  if (kind === "choice") {
    const value = String(d.value ?? "");
    const note = d.note?.trim() || undefined;
    return { ...base, value, note, text: note ? `${value} — ${note}` : value };
  }
  if (kind === "scale") {
    const value = Number(d.value);
    const note = d.note?.trim() || undefined;
    const max = q.scaleMax ?? 5;
    return { ...base, value, note, text: note ? `${value}/${max} — ${note}` : `${value}/${max}` };
  }
  if (kind === "scales") {
    const rows = (q.rows ?? []).map((r) => ({ id: r.id, value: d.rows?.[r.id] ?? 0 }));
    const text = (q.rows ?? [])
      .map((r) => `${r.label}: ${d.rows?.[r.id] ?? "–"}/5`)
      .join("  ·  ");
    return { ...base, rows, text };
  }
  if (kind === "ranking") {
    const order = d.order ?? (q.items ?? []).map((i) => i.id);
    const labelById = new Map((q.items ?? []).map((i) => [i.id, i.label]));
    const text = order.map((id, i) => `${i + 1}. ${labelById.get(id) ?? id}`).join("  ·  ");
    return { ...base, order, text };
  }
  if (kind === "fill") {
    const { parts, blanks, count } = fillShape(q);
    const fills = d.fills ?? [];
    const sentences: string[] = [];
    for (let r = 0; r < count; r++) {
      const rowFills = fills[r] ?? [];
      const empty = blanks > 0 && rowFills.every((v) => !v?.trim());
      if (r > 0 && empty) continue; // drop unfilled extra copies
      sentences.push(
        parts
          .map((seg, i) => seg + (i < blanks ? (rowFills[i]?.trim() || "___") : ""))
          .join("")
          .trim()
      );
    }
    return { ...base, fills, text: sentences.join("  ·  ") };
  }
  if (kind === "wordbank") {
    const groups = q.wordGroups ?? [];
    const words = d.words ?? {};
    const text = groups
      .map((g) => `${g.label}: ${(words[g.id] ?? []).join(", ") || "—"}`)
      .join("  ·  ");
    return { ...base, words, text };
  }
  return { ...base, text: String(d.value ?? "").trim() };
}

// Reorderable list for `kind: "ranking"`. Two ways to reorder, so people
// use whichever they find easier: the ▲▼ buttons, or press-and-drag by the
// grip handle. The drag path uses Pointer Events + pointer capture, so one
// code path covers mouse, touch and pen; `touch-action: none` on the grip
// stops a touch-drag from scrolling the page instead.
function RankingInput({
  items,
  order,
  onChange,
}: {
  items: QuestionnaireRankItem[];
  order: string[];
  onChange: (next: string[]) => void;
}) {
  const labelById = useMemo(() => new Map(items.map((i) => [i.id, i.label])), [items]);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const [draggingId, setDraggingId] = useState<string | null>(null);

  function move(index: number, dir: -1 | 1) {
    const swap = index + dir;
    if (swap < 0 || swap >= order.length) return;
    const next = [...order];
    [next[index], next[swap]] = [next[swap], next[index]];
    onChange(next);
  }

  function handlePointerDown(e: React.PointerEvent, id: string) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingId(id);
  }

  // Reorder live: drop the dragged row into the slot whose midpoint the
  // pointer has crossed. `order` here is this render's value, which is
  // always current because the handler is recreated each render.
  function handlePointerMove(e: React.PointerEvent, id: string) {
    if (draggingId !== id) return;
    e.preventDefault();
    const y = e.clientY;
    const others = order.filter((x) => x !== id);
    let target = others.length;
    for (let i = 0; i < others.length; i++) {
      const el = rowRefs.current.get(others[i]);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        target = i;
        break;
      }
    }
    const next = [...others];
    next.splice(target, 0, id);
    if (next.some((x, i) => x !== order[i])) onChange(next);
  }

  function endDrag(e: React.PointerEvent) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingId(null);
  }

  return (
    <ol className="flex flex-col gap-2">
      {order.map((id, index) => {
        const label = labelById.get(id);
        if (!label) return null;
        const dragging = draggingId === id;
        return (
          <li
            key={id}
            ref={(el) => {
              if (el) rowRefs.current.set(id, el);
              else rowRefs.current.delete(id);
            }}
            className={`flex select-none items-center gap-2 rounded-sm border-2 px-2.5 py-3 ${
              dragging
                ? "border-brand bg-white/[0.09]"
                : "border-white/15 bg-white/[0.05]"
            }`}
          >
            <button
              type="button"
              aria-label="Drag to reorder"
              onPointerDown={(e) => handlePointerDown(e, id)}
              onPointerMove={(e) => handlePointerMove(e, id)}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="shrink-0 touch-none cursor-grab px-1 text-white/35 hover:text-brand active:cursor-grabbing"
            >
              <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
                <circle cx="3" cy="3" r="1.5" />
                <circle cx="9" cy="3" r="1.5" />
                <circle cx="3" cy="9" r="1.5" />
                <circle cx="9" cy="9" r="1.5" />
                <circle cx="3" cy="15" r="1.5" />
                <circle cx="9" cy="15" r="1.5" />
              </svg>
            </button>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-bold text-brand tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 text-sm font-semibold leading-snug">{label}</span>
            <div className="flex shrink-0 flex-col">
              <button
                type="button"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label="Move up"
                className="px-2 py-0.5 text-lg leading-none text-white/50 hover:text-brand disabled:opacity-20"
              >
                ▲
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === order.length - 1}
                aria-label="Move down"
                className="px-2 py-0.5 text-lg leading-none text-white/50 hover:text-brand disabled:opacity-20"
              >
                ▼
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// The brand grain/glow image (public/brand/hero-backdrop.jpg) sits at the
// top of the page; its lower half is masked to transparent so it dissolves
// into the flat #3F0315 (`bg-ink`) body below with no seam. Decorative.
function HeroGlow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[72vh] max-h-[760px] min-h-[380px] bg-cover bg-top bg-no-repeat"
      style={{
        backgroundImage: "url(/brand/hero-backdrop.jpg)",
        maskImage: "linear-gradient(to bottom, #000 0%, #000 48%, rgba(0,0,0,0) 92%)",
        WebkitMaskImage: "linear-gradient(to bottom, #000 0%, #000 48%, rgba(0,0,0,0) 92%)",
      }}
    />
  );
}

// Tap-to-pick word chips for `kind: "wordbank"`. One or more capped groups
// (e.g. "sounds like" / "never sounds like") share one suggested bank;
// `allowCustom` adds a per-group "+ add" field for a word that isn't there.
function WordBankInput({
  groups,
  bank,
  allowCustom,
  value,
  onChange,
}: {
  groups: QuestionnaireWordGroup[];
  bank: string[];
  allowCustom?: boolean;
  value: Record<string, string[]>;
  onChange: (v: Record<string, string[]>) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  function toggle(gid: string, word: string, max: number) {
    const cur = value[gid] ?? [];
    if (cur.includes(word)) {
      onChange({ ...value, [gid]: cur.filter((w) => w !== word) });
    } else if (cur.length < max) {
      onChange({ ...value, [gid]: [...cur, word] });
    }
  }
  function addCustom(gid: string, max: number) {
    const w = (drafts[gid] ?? "").trim();
    setDrafts((d) => ({ ...d, [gid]: "" }));
    if (!w) return;
    const cur = value[gid] ?? [];
    if (cur.includes(w) || cur.length >= max) return;
    onChange({ ...value, [gid]: [...cur, w] });
  }

  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => {
        const chosen = value[g.id] ?? [];
        const extras = chosen.filter((w) => !bank.includes(w));
        const full = chosen.length >= g.max;
        return (
          <div key={g.id} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-white/80">{g.label}</span>
              <span className="text-xs tabular-nums text-white/45">
                {chosen.length}/{g.max}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[...bank, ...extras].map((word) => {
                const on = chosen.includes(word);
                return (
                  <button
                    key={word}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(g.id, word, g.max)}
                    disabled={!on && full}
                    className={`rounded-full border px-3 py-1.5 text-sm transition ${
                      on
                        ? "border-brand bg-brand font-semibold text-white"
                        : full
                          ? "border-white/12 text-white/30"
                          : "border-white/25 bg-white/[0.04] text-white/80 hover:border-white/50"
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
              {allowCustom && !full && (
                <input
                  type="text"
                  value={drafts[g.id] ?? ""}
                  onChange={(e) =>
                    setDrafts((d) => ({ ...d, [g.id]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustom(g.id, g.max);
                    }
                  }}
                  onBlur={() => addCustom(g.id, g.max)}
                  placeholder="+ add"
                  maxLength={24}
                  aria-label={`Add a word to "${g.label}"`}
                  className="w-24 rounded-full border border-dashed border-white/30 bg-transparent px-3 py-1.5 text-sm text-white placeholder:text-white/35 outline-none focus:border-brand"
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Renders just the answer input for one question - whichever `kind` it is.
// Pulled out of the per-step render so that block (one big kind switch)
// isn't duplicated or buried inside step-navigation logic.
function QuestionBody({
  q,
  d,
  setDraft,
  setRow,
}: {
  q: QuestionnaireQuestion;
  d: Draft | undefined;
  setDraft: (id: string, patch: Partial<Draft>) => void;
  setRow: (id: string, rowId: string, value: number) => void;
}) {
  const kind = q.kind ?? "text";

  if (kind === "text") {
    return (
      <textarea
        value={typeof d?.value === "string" ? d.value : ""}
        onChange={(e) => setDraft(q.id, { value: e.target.value })}
        maxLength={2000}
        rows={4}
        autoFocus
        className="w-full rounded-sm border border-white/25 bg-white/[0.05] px-3.5 py-3 text-base leading-relaxed text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
      />
    );
  }

  if (kind === "choice") {
    return (
      <div role="radiogroup" aria-label={q.text} className="flex flex-col gap-2.5">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-white/45">
          Select one
        </p>
        {(q.options ?? []).map((opt) => {
          const selected = d?.value === opt;
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setDraft(q.id, { value: opt })}
              className={`flex items-start gap-3 rounded-sm border-2 px-4 py-3.5 text-left text-[0.95rem] font-semibold leading-snug transition ${
                selected
                  ? "border-brand bg-brand text-white"
                  : "border-white/20 bg-white/[0.05] text-white/90 hover:border-white/45"
              }`}
            >
              <span
                className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                  selected ? "border-white" : "border-white/40"
                }`}
              >
                {selected && <span className="h-2 w-2 rounded-full bg-white" />}
              </span>
              <span className="min-w-0 flex-1">{opt}</span>
            </button>
          );
        })}
        {q.allowNote && d?.value !== undefined && (
          <textarea
            value={d?.note ?? ""}
            onChange={(e) => setDraft(q.id, { note: e.target.value })}
            placeholder="Why? (optional)"
            maxLength={600}
            rows={2}
            className="mt-1 w-full rounded-sm border border-white/25 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
        )}
      </div>
    );
  }

  if (kind === "scale") {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          {scaleNumbers(q).map((n) => {
            const selected = d?.value === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setDraft(q.id, { value: n })}
                className={`h-11 flex-1 rounded-sm border-2 text-base font-bold tabular-nums transition ${
                  selected
                    ? "border-brand bg-brand text-white"
                    : "border-white/20 bg-white/[0.05] text-white/75 hover:border-white/45"
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
        {(q.minLabel || q.maxLabel) && (
          <div className="flex justify-between text-xs text-white/50">
            <span>{q.minLabel}</span>
            <span>{q.maxLabel}</span>
          </div>
        )}
        {q.allowNote && d?.value !== undefined && (
          <textarea
            value={d?.note ?? ""}
            onChange={(e) => setDraft(q.id, { note: e.target.value })}
            placeholder="Why? (optional)"
            maxLength={600}
            rows={2}
            className="mt-1 w-full rounded-sm border border-white/25 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
        )}
      </div>
    );
  }

  if (kind === "scales") {
    return (
      <div className="flex flex-col gap-6">
        {(q.rows ?? []).map((r) => {
          const val = d?.rows?.[r.id];
          const answered = typeof val === "number";
          const showLabel = r.label && r.label !== `${r.minLabel} ↔ ${r.maxLabel}`;
          return (
            <div key={r.id} className="flex flex-col gap-2">
              {showLabel && (
                <span className="text-sm font-medium text-white/80">{r.label}</span>
              )}
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={answered ? val : 3}
                onChange={(e) => setRow(q.id, r.id, Number(e.target.value))}
                aria-label={r.label}
                className={`dial-range w-full ${answered ? "" : "dial-range--empty"}`}
              />
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-white/55">{r.minLabel}</span>
                <span className="font-bold tabular-nums text-white/70">
                  {answered ? `${val}/5` : "drag to rate"}
                </span>
                <span className="text-white/55">{r.maxLabel}</span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (kind === "ranking") {
    return (
      <RankingInput
        items={q.items ?? []}
        order={d?.order ?? (q.items ?? []).map((i) => i.id)}
        onChange={(next) => setDraft(q.id, { order: next })}
      />
    );
  }

  if (kind === "fill") {
    const { parts, blanks, count } = fillShape(q);
    const setFill = (r: number, b: number, val: string) => {
      const fills = (d?.fills ?? []).map((row) => [...(row ?? [])]);
      while (fills.length < count) fills.push([]);
      while (fills[r].length < blanks) fills[r].push("");
      fills[r][b] = val;
      setDraft(q.id, { fills });
    };
    return (
      <div className="flex flex-col gap-3.5">
        {Array.from({ length: count }).map((_, r) => (
          <p
            key={r}
            className="flex flex-wrap items-baseline gap-x-1.5 gap-y-2 text-[1.05rem] leading-relaxed text-white/90"
          >
            {count > 1 && (
              <span className="mr-0.5 text-sm font-bold tabular-nums text-white/40">
                {r + 1}
              </span>
            )}
            {parts.map((seg, i) => {
              const lg = i < blanks && blankSize(q, i) === "lg";
              return (
                <span key={i} className="contents">
                  {seg && <span>{seg}</span>}
                  {i < blanks && (
                    <input
                      type="text"
                      value={d?.fills?.[r]?.[i] ?? ""}
                      onChange={(e) => setFill(r, i, e.target.value)}
                      maxLength={lg ? 140 : 60}
                      aria-label={`Blank ${i + 1}${count > 1 ? `, sentence ${r + 1}` : ""}`}
                      className={`min-w-0 border-0 border-b-2 border-white/40 bg-transparent px-1 pb-0.5 font-semibold text-white outline-none focus:border-brand ${
                        lg ? "flex-1 basis-56 text-left" : "w-32 text-center"
                      }`}
                    />
                  )}
                </span>
              );
            })}
          </p>
        ))}
      </div>
    );
  }

  if (kind === "wordbank") {
    return (
      <WordBankInput
        groups={q.wordGroups ?? []}
        bank={q.wordOptions ?? []}
        allowCustom={q.allowCustom}
        value={d?.words ?? {}}
        onChange={(v) => setDraft(q.id, { words: v })}
      />
    );
  }

  return null;
}

export function QuestionnaireFlow({
  sessionId,
  sessionName,
  exercises,
}: {
  sessionId: string;
  sessionName: string;
  exercises: Exercise[];
}) {
  const supabase = useMemo(() => createClient(), []);

  const [attendee, setAttendee] = useState<StoredAttendee | null | undefined>(undefined);
  const [nameInput, setNameInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [done, setDone] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, Draft>>({});
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showGaps, setShowGaps] = useState(false);

  useEffect(() => {
    const stored = loadAttendee(sessionId);
    setAttendee(stored);
    if (stored) setDone(loadDone(sessionId, stored.id));
  }, [sessionId]);

  const currentExercise = useMemo(
    () => exercises.find((e) => !done.includes(e.id)) ?? null,
    [exercises, done]
  );

  // Seed ranking questions with the config order, then layer any saved
  // draft (answers + which step they were on) on top. Runs whenever we
  // move to a different questionnaire. Falls back to reading a pre-step
  // draft (a plain answers map, no wrapper) so anyone mid-questionnaire
  // when this shipped doesn't lose their progress.
  useEffect(() => {
    if (!currentExercise || !attendee) return;
    const config = currentExercise.config as QuestionnaireConfig;
    const seeded: Record<string, Draft> = {};
    for (const q of config.questions) {
      if ((q.kind ?? "text") === "ranking") {
        seeded[q.id] = { order: (q.items ?? []).map((i) => i.id) };
      }
    }
    let savedStep = 0;
    try {
      const raw = localStorage.getItem(draftKey(sessionId, attendee.id, currentExercise.id));
      if (raw) {
        const saved = JSON.parse(raw) as {
          step?: number;
          answers?: Record<string, Draft>;
        };
        const isWrapped = saved && typeof saved === "object" && "answers" in saved;
        const savedAnswers = isWrapped
          ? (saved.answers ?? {})
          : ((saved as unknown as Record<string, Draft>) ?? {});
        for (const [k, v] of Object.entries(savedAnswers)) seeded[k] = { ...seeded[k], ...v };
        if (isWrapped && typeof saved.step === "number") savedStep = saved.step;
      }
    } catch {
      // ignore a corrupt draft - the seeded state is a fine starting point
    }
    setAnswers(seeded);
    setStep(Math.min(Math.max(savedStep, 0), Math.max(config.questions.length - 1, 0)));
    setShowGaps(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExercise?.id, attendee?.id, sessionId]);

  // Persist the draft (answers + current step) on every change.
  useEffect(() => {
    if (!currentExercise || !attendee) return;
    try {
      localStorage.setItem(
        draftKey(sessionId, attendee.id, currentExercise.id),
        JSON.stringify({ step, answers })
      );
    } catch {
      // storage full / disabled - drafts just won't survive a refresh
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, step, currentExercise?.id, attendee?.id, sessionId]);

  function setDraft(id: string, patch: Partial<Draft>) {
    setAnswers((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }
  function setRow(id: string, rowId: string, value: number) {
    setAnswers((prev) => ({
      ...prev,
      [id]: { ...prev[id], rows: { ...prev[id]?.rows, [rowId]: value } },
    }));
  }
  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const name = nameInput.trim();
    if (!name) return;

    setJoining(true);
    setJoinError(null);
    const id = crypto.randomUUID();

    try {
      await submitWithRetry(supabase, "attendees", { id, session_id: sessionId, name });
      const record = { id, name };
      localStorage.setItem(attendeeKey(sessionId), JSON.stringify(record));
      setAttendee(record);
    } catch {
      setJoinError("Couldn't start — check your connection and try again.");
    } finally {
      setJoining(false);
    }
  }

  async function handleSubmit() {
    if (!attendee || !currentExercise) return;
    const config = currentExercise.config as QuestionnaireConfig;

    // Belt-and-braces: normal step-by-step navigation already validates
    // each question before advancing, so this should never actually find
    // a gap - but if it does, jump back to it instead of submitting.
    const gapIndex = config.questions.findIndex((q) => !isComplete(q, answers[q.id]));
    if (gapIndex !== -1) {
      setStep(gapIndex);
      setShowGaps(true);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: {
          answers: config.questions.map((q) => serializeAnswer(q, answers[q.id] ?? {})),
        },
      });

      const next = [...done, currentExercise.id];
      setDone(next);
      localStorage.setItem(progressKey(sessionId, attendee.id), JSON.stringify(next));
      try {
        localStorage.removeItem(draftKey(sessionId, attendee.id, currentExercise.id));
      } catch {
        // best-effort cleanup
      }
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (attendee === undefined) return null;

  // ---- name gate ----
  if (!attendee) {
    return (
      <main className="relative isolate min-h-screen overflow-hidden bg-ink px-6 py-24 text-white">
        <HeroGlow />
        <div className="relative z-10 mx-auto flex max-w-md flex-col gap-6">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
            Studio Ruffle · Pre-session
          </span>
          <h1 className="font-display text-4xl leading-tight">{sessionName}</h1>
          <p className="text-white/65">
            A few questions before we meet — they do the divergent thinking so
            the session itself is all decisions. Takes about ten minutes.
          </p>
          <form onSubmit={handleJoin} className="mt-2 flex flex-col gap-3">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Your name"
              autoFocus
              required
              maxLength={60}
              className="rounded-sm border border-white/25 bg-white/[0.05] px-4 py-3.5 text-lg text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
            />
            <button
              type="submit"
              disabled={joining}
              className="rounded-sm bg-brand px-4 py-3.5 text-lg font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
            >
              {joining ? "Starting…" : "Start"}
            </button>
            {joinError && <p className="text-sm text-red-300">{joinError}</p>}
          </form>
        </div>
      </main>
    );
  }

  // ---- end states ----
  if (!currentExercise) {
    return (
      <main className="relative isolate min-h-screen overflow-hidden bg-ink px-6 py-24 text-white">
        <HeroGlow />
        <div className="relative z-10 mx-auto flex max-w-md flex-col gap-3">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
            Studio Ruffle · Pre-session
          </span>
          <h1 className="font-display text-4xl leading-tight">
            {exercises.length === 0 ? "Nothing to answer yet" : "That's everything — thank you"}
          </h1>
          <p className="text-white/65">
            {exercises.length === 0
              ? "The facilitator hasn't added any questions yet — check back soon."
              : "Your answers are in. We'll pick it up together at the session."}
          </p>
        </div>
      </main>
    );
  }

  const config = currentExercise.config as QuestionnaireConfig;
  const totalSteps = config.questions.length;

  // Unique section names in first-seen order, for the "Part X of Y" label.
  const labelledSections: string[] = [];
  for (const q of config.questions) {
    if (q.section && !labelledSections.includes(q.section)) labelledSections.push(q.section);
  }

  const stepIndex = Math.min(Math.max(step, 0), Math.max(totalSteps - 1, 0));
  const currentQuestion = config.questions[stepIndex];
  const d = answers[currentQuestion.id];
  const sectionIdx = currentQuestion.section ? labelledSections.indexOf(currentQuestion.section) : -1;
  const isLastStep = stepIndex === totalSteps - 1;
  const missing = showGaps && !isComplete(currentQuestion, d);

  function goNext() {
    if (!isComplete(currentQuestion, d)) {
      setShowGaps(true);
      return;
    }
    setShowGaps(false);
    if (isLastStep) {
      handleSubmit();
    } else {
      setStep((s) => Math.min(s + 1, totalSteps - 1));
    }
  }
  function goBack() {
    setShowGaps(false);
    setStep((s) => Math.max(s - 1, 0));
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-ink px-6 pb-16 pt-20 text-white">
      <HeroGlow />
      <div className="relative z-10 mx-auto flex min-h-[80vh] max-w-xl flex-col">
        <header className="flex flex-col gap-4 pb-8">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
            Studio Ruffle · Pre-session
          </span>
          <h1 className="font-display text-4xl leading-tight">{sessionName}</h1>
          {stepIndex === 0 && (
            <p className="text-white/65">
              A few questions before we meet — they do the divergent thinking
              so the session itself is all decisions.
            </p>
          )}
        </header>

        <div className="flex flex-col gap-3 border-y border-white/15 py-5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-white/50">
              {sectionIdx >= 0
                ? `Part ${sectionIdx + 1} of ${labelledSections.length} · ${currentQuestion.section}`
                : "Question"}
            </span>
            <span className="text-xs tabular-nums text-white/45">
              Step {stepIndex + 1} of {totalSteps}
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-300"
              style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2 py-10">
          <p className="text-[1.2rem] font-medium leading-snug text-white">
            {currentQuestion.text}
            {missing && (
              <span className="ml-2 align-middle text-xs font-semibold uppercase tracking-wide text-brand">
                needs an answer
              </span>
            )}
          </p>
          {currentQuestion.help && (
            <p className="text-sm text-white/50">{currentQuestion.help}</p>
          )}
          <div className="mt-4">
            <QuestionBody q={currentQuestion} d={d} setDraft={setDraft} setRow={setRow} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-white/15 pt-6">
          <button
            type="button"
            onClick={goBack}
            disabled={stepIndex === 0 || submitting}
            className="rounded-sm px-2 py-3 text-sm font-semibold text-white/60 transition hover:text-white disabled:opacity-30"
          >
            &larr; Back
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={submitting}
            className="rounded-sm bg-brand px-7 py-3.5 text-base font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            {submitting ? "Submitting…" : isLastStep ? "Submit" : "Next"}
          </button>
        </div>
        {submitError && (
          <p className="pt-3 text-sm text-red-300">
            {submitError}{" "}
            <button onClick={handleSubmit} className="underline">
              Retry
            </button>
          </p>
        )}
      </div>
    </main>
  );
}
