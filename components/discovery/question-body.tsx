"use client";

import { focusOnDesktop } from "./focus-on-desktop";
import { useId, useMemo, useRef, useState } from "react";
import { AudioRecorder, type AudioClip } from "./audio-recorder";
import { OptionLabel } from "./option-label";
import { CollapsePair } from "./collapse-pair";
import { Reveal } from "./reveal";
import { blankSize, fillShape, isOtherOption, scaleNumbers, type Draft } from "@/lib/question-logic";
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
  // Spoken (not shown) confirmation of where an item ended up.
  const [announcement, setAnnouncement] = useState("");

  function move(index: number, dir: -1 | 1) {
    const swap = index + dir;
    if (swap < 0 || swap >= order.length) return;
    const next = [...order];
    [next[index], next[swap]] = [next[swap], next[index]];
    onChange(next);
    setAnnouncement(`${labelById.get(order[index])} moved to position ${swap + 1} of ${order.length}`);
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
    if (draggingId) {
      setAnnouncement(`${labelById.get(draggingId)} placed at position ${order.indexOf(draggingId) + 1} of ${order.length}`);
    }
  }

  return (
    <>
    <p role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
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
            className={`flex select-none items-center gap-2 rounded-2xl border px-2.5 py-3 ${
              dragging ? "border-brand bg-white/[0.12]" : "glass"
            }`}
          >
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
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
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-xs font-bold text-brand tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 text-sm font-semibold leading-snug">{label}</span>
            <div className="flex shrink-0 flex-col">
              <button
                type="button"
                onClick={() => move(index, -1)}
                aria-disabled={index === 0}
                aria-label={`Move ${label} up`}
                className="px-2 py-0.5 text-lg leading-none text-white/50 hover:text-brand aria-disabled:opacity-20 aria-disabled:hover:text-white/50"
              >
                ▲
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                aria-disabled={index === order.length - 1}
                aria-label={`Move ${label} down`}
                className="px-2 py-0.5 text-lg leading-none text-white/50 hover:text-brand aria-disabled:opacity-20 aria-disabled:hover:text-white/50"
              >
                ▼
              </button>
            </div>
          </li>
        );
      })}
    </ol>
    </>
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
  const idBase = useId();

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
              <span id={`${idBase}-${g.id}`} className="text-sm font-medium text-white/80">{g.label}</span>
              <span className="text-xs tabular-nums text-white/45">
                {chosen.length}/{g.max}
              </span>
            </div>
            <div role="group" aria-labelledby={`${idBase}-${g.id}`} className="flex flex-wrap gap-1.5">
              {[...bank, ...extras].map((word) => {
                const on = chosen.includes(word);
                return (
                  <button
                    key={word}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(g.id, word, g.max)}
                    disabled={!on && full}
                    className={`rounded-xl border px-4 py-2 text-sm transition motion-safe:active:scale-95 ${
                      on
                        ? "select-pop glass-on font-medium"
                        : full
                          ? "border-white/12 text-white/30"
                          : "glass text-white/85"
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
                  className="w-24 rounded-xl border border-dashed border-white/30 bg-transparent px-3 py-1.5 text-sm text-white placeholder:text-white/35 outline-none focus:border-brand"
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// A collapsed-by-default "View the N ___" disclosure showing a reference
// list pulled live from another exercise (see referenceExerciseId on
// QuestionItemConfig) - collapsed so it doesn't crowd the question by
// default, expandable for anyone who's forgotten what the list said.
function ReferenceListToggle({ items }: { items: { id: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="glass-still w-full rounded-2xl">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-sm font-semibold text-brand"
      >
        {open ? "Hide" : "View"} the {items.length} direction{items.length === 1 ? "" : "s"}
        <span className="text-xs">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <ol className="flex flex-col gap-2 border-t border-white/10 px-3.5 py-3">
          {items.map((item, i) => (
            <li key={item.id} className="flex gap-2 text-sm text-white/80">
              <span className="shrink-0 text-white/50">{i + 1}.</span>
              <span className="min-w-0 flex-1">
                <OptionLabel
                  label={item.label}
                  titleClassName="text-sm font-semibold leading-snug text-white"
                  detailClassName="mt-0.5 text-xs font-normal leading-snug text-white/60"
                />
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Renders just the answer input for one question - whichever `kind` it is.
// Shared by both attendee-facing flows since a `type: "question"` item can
// now be delivered either async or live.
// Ranked rival slots: a podium of up to three. Each slot is a name plus what
// that rival is good at (what makes them a threat). Only the first name is
// required; the next slots open one at a time.
function RivalSlots({
  q,
  d,
  setDraft,
}: {
  q: QuestionItemConfig;
  d: Draft | undefined;
  setDraft: (patch: Partial<Draft>) => void;
}) {
  const slots = Math.min(5, Math.max(1, q.slots ?? 3));
  const rivals = d?.rivals ?? [];
  const named = (i: number) => Boolean(rivals[i]?.name?.trim() || rivals[i]?.threat?.trim());
  const [open, setOpen] = useState(() => {
    let last = 0;
    for (let i = 0; i < slots; i++) if (named(i)) last = i;
    return last + 1;
  });
  const ordinal = ["1st", "2nd", "3rd", "4th", "5th"];
  const heading = ["Biggest rival", "Next biggest", "Third", "Fourth", "Fifth"];
  const set = (i: number, patch: Partial<{ name: string; threat: string }>) => {
    const next = Array.from({ length: slots }, (_, k) => ({ name: rivals[k]?.name ?? "", threat: rivals[k]?.threat ?? "" }));
    next[i] = { ...next[i], ...patch };
    setDraft({ rivals: next });
  };
  const fieldClass =
    "w-full glass-field rounded-xl px-3.5 py-2.5 text-base text-white outline-none placeholder:text-white/40";

  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: open }).map((_, i) => (
        <div key={i} className="glass-still flex flex-col gap-3 rounded-3xl p-4">
          <div className="flex items-center gap-3">
            <span
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-semibold ${
                i === 0 ? "bg-brand text-ink" : "border border-white/20 text-white/70"
              }`}
            >
              {ordinal[i]}
            </span>
            <span className="text-sm font-medium text-white/80">{heading[i]}</span>
          </div>
          <input
            type="text"
            value={rivals[i]?.name ?? ""}
            onChange={(e) => set(i, { name: e.target.value })}
            maxLength={80}
            placeholder="Name a rival"
            aria-label={`${heading[i]}: name`}
            className={fieldClass}
          />
          <textarea
            value={rivals[i]?.threat ?? ""}
            onChange={(e) => set(i, { threat: e.target.value })}
            maxLength={240}
            rows={2}
            placeholder="What are they good at? What makes them a threat?"
            aria-label={`${heading[i]}: what makes them a threat`}
            className={fieldClass}
          />
        </div>
      ))}
      {open < slots && named(open - 1) && (
        <button
          type="button"
          onClick={() => setOpen((n) => Math.min(slots, n + 1))}
          className="group flex items-center gap-3 self-center rounded-2xl border border-brand/70 bg-brand/10 py-2.5 pl-3 pr-6 text-base font-medium text-white transition hover:border-brand hover:bg-brand/20 active:scale-[0.98] motion-reduce:transition-none"
        >
          <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-brand text-white transition-transform duration-200 group-hover:rotate-90 motion-reduce:transition-none">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M8 3v10M3 8h10" />
            </svg>
          </span>
          Add a {ordinal[open]} rival
        </button>
      )}
    </div>
  );
}

export function QuestionBody({
  q,
  d,
  setDraft,
  setRow,
  referenceItems,
  audioClip,
  onAudioClip,
  onAudioRemove,
}: {
  q: QuestionItemConfig;
  d: Draft | undefined;
  setDraft: (patch: Partial<Draft>) => void;
  setRow: (rowId: string, value: number) => void;
  // Resolved live from another exercise in this discovery (see
  // referenceExerciseId) - always the current list, never a stale copy.
  referenceItems?: { id: string; label: string }[] | null;
  // Voice note for a text question with allowAudio: the fresh recording
  // (held by the flow until submit) and its handlers. The already-saved
  // note, if any, comes from the draft (`d.audio`).
  audioClip?: AudioClip | null;
  onAudioClip?: (clip: AudioClip) => void;
  onAudioRemove?: () => void;
}) {
  const kind = q.kind ?? "text";

  if (kind === "text") {
    return (
      <div className="flex flex-col gap-3">
        {referenceItems && referenceItems.length > 0 && (
          <ReferenceListToggle items={referenceItems} />
        )}
        <textarea
          value={typeof d?.value === "string" ? d.value : ""}
          onChange={(e) => setDraft({ value: e.target.value })}
          maxLength={2000}
          rows={4}
          aria-label={q.text}
          ref={focusOnDesktop}
          className="w-full glass-field rounded-2xl px-3.5 py-3 text-base leading-relaxed text-white placeholder:text-white/40 outline-none"
        />
        {typeof d?.value === "string" && d.value.trim() !== "" && (
          <p className="-mt-1 text-right text-xs tabular-nums text-white/45">
            {d.value.trim().split(/\s+/).length} {d.value.trim().split(/\s+/).length === 1 ? "word" : "words"}
          </p>
        )}
        {q.allowAudio && onAudioClip && onAudioRemove && (
          <AudioRecorder
            clip={audioClip ?? null}
            saved={d?.audio ? { url: d.audio.url, seconds: d.audio.seconds } : null}
            onClip={onAudioClip}
            onRemove={onAudioRemove}
          />
        )}
      </div>
    );
  }

  // A two-option choice is an A-or-B screen: same grow-and-fold selector as
  // the pick-a-side pairs. (An "Other" option needs its text box, so those
  // keep the plain list.)
  if (kind === "choice" && (q.options ?? []).length === 2 && !(q.options ?? []).some(isOtherOption)) {
    const opts = q.options ?? [];
    return (
      <div className="flex flex-col gap-2.5">
        <CollapsePair
          ariaLabel={q.text}
          options={opts.map((o) => ({ key: o, label: o }))}
          selectedKey={typeof d?.value === "string" && opts.includes(d.value) ? d.value : null}
          onSelect={(k) => setDraft(q.allowNote ? { value: k } : { value: k, note: "" })}
        />
        {q.allowNote && d?.value !== undefined && (
          <textarea
            value={d?.note ?? ""}
            onChange={(e) => setDraft({ note: e.target.value })}
            placeholder="Why? (optional)"
            maxLength={600}
            rows={2}
            className="mt-1 w-full glass-field rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none"
          />
        )}
      </div>
    );
  }

  if (kind === "choice") {
    return (
      <div
        role="radiogroup"
        aria-label={q.text}
        className="flex flex-col gap-2.5"
        onKeyDown={(e) => {
          const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"];
          if (!keys.includes(e.key)) return;
          const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
          const at = radios.indexOf(document.activeElement as HTMLElement);
          if (at === -1) return;
          e.preventDefault();
          const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
          radios[(at + step + radios.length) % radios.length].focus();
        }}
      >
        <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-white/45">
          Select one
        </p>
        {(q.options ?? []).map((opt, optIndex) => {
          const selected = d?.value === opt;
          const anySelected = (q.options ?? []).some((o) => o === d?.value);
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected || (!anySelected && optIndex === 0) ? 0 : -1}
              onClick={() =>
                // The note box doubles as the "tell us what" box for an
                // "Other" option, so clear it when moving off one.
                setDraft(
                  isOtherOption(opt) || q.allowNote ? { value: opt } : { value: opt, note: "" }
                )
              }
              className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-left text-[0.95rem] font-medium leading-snug transition motion-safe:active:scale-[0.98] ${
                selected
                  ? "select-pop glass-on"
                  : "glass text-white/90"
              }`}
            >
              <span
                className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border ${
                  selected ? "border-white" : "border-white/40"
                }`}
              >
                {selected && <span className="h-2 w-2 rounded-full bg-white" />}
              </span>
              <span className="min-w-0 flex-1">
                {/* "Title - longer description" options read as a bold line with a softer line under it, not one wall of text. */}
                <OptionLabel
                  label={opt}
                  titleClassName={opt.includes(" - ") ? "text-[1.05rem] font-semibold leading-snug text-white" : "text-[0.95rem] font-medium leading-snug"}
                  detailClassName="mt-1 text-sm font-normal leading-snug text-white/65"
                />
              </span>
            </button>
          );
        })}
        {isOtherOption(typeof d?.value === "string" ? d.value : undefined) ? (
          <Reveal>
            <input
              type="text"
              value={d?.note ?? ""}
              onChange={(e) => setDraft({ note: e.target.value })}
              placeholder={q.otherPrompt || "Please tell us more"}
              aria-label={q.otherPrompt || "Please tell us more"}
              maxLength={200}
              autoFocus
              className="mt-1 w-full glass-field rounded-2xl px-3.5 py-3 text-base text-white placeholder:text-white/40 outline-none"
            />
          </Reveal>
        ) : (
          q.allowNote &&
          d?.value !== undefined && (
            <textarea
              value={d?.note ?? ""}
              onChange={(e) => setDraft({ note: e.target.value })}
              placeholder="Why? (optional)"
              maxLength={600}
              rows={2}
              className="mt-1 w-full glass-field rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none"
            />
          )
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
                className={`h-12 flex-1 rounded-2xl border text-base font-semibold tabular-nums transition ${
                  selected
                    ? "select-pop glass-on"
                    : "glass text-white/75"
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
            className="mt-1 w-full glass-field rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none"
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
    if (q.layout === "stacked") {
      // Each blank on its own full-width row, labelled by the words in front of it
      // ("EDGE is", "not"), so nothing wraps awkwardly and the boxes are easy to tap.
      const trailing = (parts[blanks] ?? "").replace(/^[\s.,;:!?'"\u2018\u2019\u201c\u201d-]+|[\s]+$/g, "");
      return (
        <div className="flex flex-col gap-6">
          {Array.from({ length: count }).map((_, r) => (
            <div key={r} className="flex flex-col gap-4">
              {count > 1 && <span className="text-sm font-bold tabular-nums text-white/50">{r + 1}</span>}
              {Array.from({ length: blanks }).map((__, b) => {
                const label = (parts[b] ?? "").replace(/^[\s.,;:!?-]+|[\s]+$/g, "");
                return (
                  <label key={b} className="flex flex-col gap-2">
                    {label && <span className="text-left text-[1.15rem] text-white/90">{label}</span>}
                    <input
                      type="text"
                      value={d?.fills?.[r]?.[b] ?? ""}
                      onChange={(e) => setFill(r, b, e.target.value)}
                      maxLength={blankSize(q, b) === "lg" ? 140 : 60}
                      placeholder="…"
                      className="glass-field w-full rounded-xl px-3.5 py-3 text-base font-medium text-white outline-none placeholder:text-white/30"
                    />
                  </label>
                );
              })}
              {trailing && <p className="text-left text-[1.15rem] text-white/90">{trailing}</p>}
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        {Array.from({ length: count }).map((_, r) => (
          <p key={r} className="text-left text-[1.15rem] leading-[3.4rem] text-white/90">
            {count > 1 && (
              <span className="mr-2 text-sm font-bold tabular-nums text-white/50">{r + 1}</span>
            )}
            {parts.map((seg, i) => {
              const lg = i < blanks && blankSize(q, i) === "lg";
              // Punctuation right after a blank (the comma in "___, not")
              // rides with it, so a line never starts with a stray ", not".
              const lead = i > 0 ? (seg.match(/^\S*/)?.[0] ?? "") : "";
              const text = i > 0 ? seg.slice(lead.length) : seg;
              const nextLead = i < blanks ? (parts[i + 1]?.match(/^\S*/)?.[0] ?? "") : "";
              return (
                <span key={i}>
                  {text}
                  {i < blanks && (
                    <span className="whitespace-nowrap">
                      <input
                        type="text"
                        value={d?.fills?.[r]?.[i] ?? ""}
                        onChange={(e) => setFill(r, i, e.target.value)}
                        maxLength={lg ? 140 : 60}
                        aria-label={`Blank ${i + 1}${count > 1 ? `, sentence ${r + 1}` : ""}`}
                        placeholder="…"
                        className={`glass-field mx-1 inline-block max-w-[calc(100%-0.5rem)] rounded-xl px-3 py-1.5 align-middle text-base font-medium text-white outline-none placeholder:text-white/30 ${
                          lg ? "w-44 text-left sm:w-56" : "w-32 text-center sm:w-36"
                        }`}
                      />
                      {nextLead}
                    </span>
                  )}
                </span>
              );
            })}
          </p>
        ))}
      </div>
    );
  }

  if (kind === "rivals") {
    return <RivalSlots q={q} d={d} setDraft={setDraft} />;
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
