"use client";

import { useState } from "react";
import { splitLabel } from "@/components/discovery/option-label";
import { CommentsToggle, type CommentItem } from "./comments-toggle";

// How a room divides, drawn so the split is the first thing you see: one
// proportion bar across the top, then each side as its own column with a big
// count. Two sides read as left against right; three or four read as equal
// columns. Used for choices, tensions, reactions and opening moments.

export interface SplitSide {
  key: string;
  label: string;
  count: number;
  // Who picked it (names or dots), shown under the label when supplied.
  chips?: React.ReactNode;
  // The comments left by the people who picked this side, folded behind a button of its own.
  comments?: CommentItem[];
}

// Colour follows rank, not position: the side that is ahead is the bright one (bar and number alike), and the rest
// step down in strength, so the winner is the first thing you see whichever side it is. A tie, or nothing yet,
// falls back to a fixed colour per side so the bar can still be read without a legend.
const TIED = [
  { bar: "bg-brand", text: "text-brand" },
  { bar: "bg-cream", text: "text-cream" },
  { bar: "bg-white/45", text: "text-white/70" },
  { bar: "bg-white/25", text: "text-white/50" },
];
const BEHIND = [
  { bar: "bg-white/45", text: "text-white/60" },
  { bar: "bg-white/30", text: "text-white/45" },
  { bar: "bg-white/20", text: "text-white/35" },
];

interface Ranked {
  side: SplitSide;
  leader: boolean;
  bar: string;
  text: string;
}

function rank(sides: SplitSide[]): { rows: Ranked[]; anyLeader: boolean } {
  const top = Math.max(0, ...sides.map((s) => s.count));
  const leaders = top > 0 ? sides.filter((s) => s.count === top).length : 0;
  // Tied between exactly the sides shown (or nobody yet): nobody is ahead.
  const decided = leaders > 0 && leaders < sides.length;
  let behind = 0;
  const rows = sides.map((side, i) => {
    if (!decided) return { side, leader: false, ...TIED[i % TIED.length] };
    if (side.count === top) return { side, leader: true, bar: "bg-brand", text: "text-brand" };
    const tone = BEHIND[Math.min(behind, BEHIND.length - 1)];
    behind += 1;
    return { side, leader: false, ...tone };
  });
  return { rows, anyLeader: decided };
}

export function SplitSides({ sides, total, compact = false }: { sides: SplitSide[]; total: number; compact?: boolean }) {
  // Three or more sides are laid out best-first, so the order itself shows the ranking. Two stay left against right.
  const ordered = sides.length >= 3 && total > 0 ? [...sides].sort((a, b) => b.count - a.count) : sides;
  const { rows, anyLeader } = rank(ordered);

  // Too many options for columns: the ranked list on the left, and the one in focus (the leader to begin with)
  // on the right with who picked it and what they said. Tap any option to bring it up.
  if (rows.length > 4) return <RankedFocus rows={rows} total={total} />;

  const cols = Math.max(1, Math.min(rows.length, 4));
  return (
    <div className={`flex flex-col ${compact ? "gap-4" : "gap-6"}`}>
      <div className={`flex w-full gap-1 overflow-hidden rounded-full bg-white/10 ${compact ? "h-2" : "h-3.5"}`} aria-hidden="true">
        {rows.map((r) => (
          <div key={r.side.key} className={`${r.bar} transition-[flex-grow] duration-500`} style={{ flexGrow: r.side.count, flexBasis: 0 }} />
        ))}
      </div>
      <div className="grid gap-x-6 gap-y-6" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {rows.map((r, i) => {
          const s = r.side;
          const { title, detail } = splitLabel(s.label);
          const strong = r.leader || !anyLeader;
          return (
            <div
              key={s.key}
              className={`flex min-w-0 flex-col rounded-2xl ${compact ? "gap-2" : "gap-3"} ${r.leader ? "border border-brand/40 bg-brand/10 p-5" : `p-5 ${i % cols !== 0 ? "border-l border-white/10" : ""}`}`}
            >
              {r.leader && !compact && <p className="text-base font-semibold uppercase tracking-[0.18em] text-brand">{rows.length > 2 ? "Most picked" : "Ahead"}</p>}
              {compact ? (
                <div className="flex items-baseline gap-4">
                  <p className={`flex shrink-0 items-baseline gap-2 font-light leading-none tabular-nums ${r.text} ${strong ? "text-5xl" : "text-4xl"}`}>
                    {s.count}
                    <span className="whitespace-nowrap text-base font-normal text-white/40">of {total}</span>
                  </p>
                  <p className={`min-w-0 text-balance text-2xl font-medium leading-snug ${strong ? "text-white" : "text-white/70"}`}>
                    {title}
                    {detail && <span className="mt-0.5 block text-base font-normal text-white/60">{detail}</span>}
                  </p>
                </div>
              ) : (
                <>
                  <p className={`flex items-baseline gap-3 font-light leading-none tabular-nums ${r.text} ${strong ? "text-8xl" : "text-6xl"}`}>
                    {s.count}
                    <span className="whitespace-nowrap text-2xl font-normal text-white/40">of {total}</span>
                  </p>
                  <p className={`text-balance leading-snug ${strong ? "text-3xl text-white" : "text-3xl text-white/70"}`}>{title}</p>
                  {detail && <p className="text-balance text-xl leading-snug text-white/60">{detail}</p>}
                </>
              )}
              {s.chips}
              {s.comments && s.comments.length > 0 && <CommentsToggle comments={s.comments} large={false} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RankedFocus({ rows, total }: { rows: Ranked[]; total: number }) {
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.side.count));
  const focus = rows.find((r) => r.side.key === focusKey) ?? rows[0];
  const { title: fTitle, detail: fDetail } = splitLabel(focus.side.label);
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1fr_1.15fr]">
      <ol className="flex flex-col gap-2">
        {rows.map((r) => {
          const { title, detail } = splitLabel(r.side.label);
          const selected = r === focus;
          const withComments = (r.side.comments?.length ?? 0) > 0;
          return (
            <li key={r.side.key}>
              <button
                type="button"
                onClick={() => setFocusKey(r.side.key)}
                aria-pressed={selected}
                className={`flex w-full flex-col gap-2 rounded-2xl border px-5 py-4 text-left transition-colors ${
                  selected ? "border-brand/60 bg-brand/10" : "border-white/10 hover:border-white/30"
                }`}
              >
                <span className="flex items-baseline justify-between gap-4">
                  <span className={`min-w-0 text-balance text-2xl leading-snug ${selected || r.leader ? "text-white" : "text-white/70"}`}>
                    {title}
                    {detail && <span className="mt-0.5 block text-base font-normal text-white/50">{detail}</span>}
                  </span>
                  <span className={`shrink-0 whitespace-nowrap font-light leading-none tabular-nums ${r.leader ? "text-5xl text-brand" : `text-4xl ${r.text}`}`}>
                    {r.side.count}
                    {withComments && <span aria-label="has comments" className="ml-3 inline-block h-2.5 w-2.5 rounded-full bg-white/50 align-middle" />}
                  </span>
                </span>
                <span className="block h-2 rounded-full bg-white/10">
                  <span className={`block h-2 rounded-full transition-[width] duration-500 ${r.leader ? "bg-brand" : "bg-white/35"}`} style={{ width: `${(r.side.count / max) * 100}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className={`flex flex-col gap-5 rounded-3xl border p-8 ${focus.leader ? "border-brand/40 bg-brand/10" : "border-white/10 bg-white/[0.03]"}`}>
        {focus.leader && <p className="text-base font-semibold uppercase tracking-[0.18em] text-brand">Most picked</p>}
        <div>
          <p className="text-balance text-5xl font-light leading-tight text-white">{fTitle}</p>
          {fDetail && <p className="mt-2 text-balance text-2xl leading-snug text-white/60">{fDetail}</p>}
        </div>
        <p className={`flex items-baseline gap-3 font-light leading-none tabular-nums ${focus.leader ? "text-brand" : focus.text} text-9xl`}>
          {focus.side.count}
          <span className="text-3xl font-normal text-white/40">of {total}</span>
        </p>
        {focus.side.chips}
        {focus.side.comments && focus.side.comments.length > 0 && <CommentsToggle key={focus.side.key} comments={focus.side.comments} />}
      </div>
    </div>
  );
}
