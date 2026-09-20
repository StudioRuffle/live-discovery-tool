"use client";

import { useMemo, useRef, useState } from "react";
import { blankSize, fillShape, scaleNumbers, type Draft } from "@/lib/question-logic";
import type {
  QuestionItemConfig,
  QuestionnaireRankItem,
  QuestionnaireWordGroup,
} from "@/lib/types";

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
            className={`flex select-none items-center gap-2 rounded-xl border-2 px-2.5 py-3 ${
              dragging ? "border-brand bg-white/[0.09]" : "border-line bg-white/[0.05]"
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
                  onChange={(e) => setDrafts((d) => ({ ...d, [g.id]: e.target.value }))}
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
// Shared by both attendee-facing flows since a `type: "question"` item can
// now be delivered either async or live.
export function QuestionBody({
  q,
  d,
  setDraft,
  setRow,
}: {
  q: QuestionItemConfig;
  d: Draft | undefined;
  setDraft: (patch: Partial<Draft>) => void;
  setRow: (rowId: string, value: number) => void;
}) {
  const kind = q.kind ?? "text";

  if (kind === "text") {
    return (
      <textarea
        value={typeof d?.value === "string" ? d.value : ""}
        onChange={(e) => setDraft({ value: e.target.value })}
        maxLength={2000}
        rows={4}
        autoFocus
        className="w-full rounded-xl border border-line bg-white/[0.05] px-3.5 py-3 text-base leading-relaxed text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
              onClick={() => setDraft({ value: opt })}
              className={`flex items-start gap-3 rounded-xl border-2 px-4 py-3.5 text-left text-[0.95rem] font-semibold leading-snug transition ${
                selected
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-white/[0.05] text-white/90 hover:border-white/45"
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
            onChange={(e) => setDraft({ note: e.target.value })}
            placeholder="Why? (optional)"
            maxLength={600}
            rows={2}
            className="mt-1 w-full rounded-xl border border-line bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
                onClick={() => setDraft({ value: n })}
                className={`h-11 flex-1 rounded-xl border-2 text-base font-bold tabular-nums transition ${
                  selected
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-white/[0.05] text-white/75 hover:border-white/45"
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
            onChange={(e) => setDraft({ note: e.target.value })}
            placeholder="Why? (optional)"
            maxLength={600}
            rows={2}
            className="mt-1 w-full rounded-xl border border-line bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
              {showLabel && <span className="text-sm font-medium text-white/80">{r.label}</span>}
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={answered ? val : 3}
                onChange={(e) => setRow(r.id, Number(e.target.value))}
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
        onChange={(next) => setDraft({ order: next })}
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
      setDraft({ fills });
    };
    return (
      <div className="flex flex-col gap-3.5">
        {Array.from({ length: count }).map((_, r) => (
          <p
            key={r}
            className="flex flex-wrap items-baseline gap-x-1.5 gap-y-2 text-[1.05rem] leading-relaxed text-white/90"
          >
            {count > 1 && (
              <span className="mr-0.5 text-sm font-bold tabular-nums text-white/40">{r + 1}</span>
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
        onChange={(v) => setDraft({ words: v })}
      />
    );
  }

  return null;
}
