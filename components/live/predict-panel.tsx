"use client";

import { Dot, useShowNames, usePeople } from "./live-people";
import { pointsGrid, rankingGrid } from "@/lib/live/splits";
import type { Person } from "@/lib/live/people";
import type {
  Exercise,
  PairExerciseConfig,
  PointAllocationConfig,
  PriorityRankingConfig,
  QuestionItemConfig,
} from "@/lib/types";
import { CheckIcon, CrossIcon } from "@/components/discovery/check-icon";

// "Predict the room", shown after the reveal: what the room actually did,
// who guessed right, and how well the room read itself.

export function PredictPanel({ exercise, target }: { exercise: Exercise; target: Exercise | undefined }) {
  const mine = usePeople(exercise.id);
  const theirs = usePeople(target?.id ?? exercise.id);
  const showNames = useShowNames();

  if (!target) return <p className="text-2xl text-white/50">This prediction isn&apos;t linked to an exercise yet.</p>;
  if (!mine || !theirs) return <p className="text-2xl text-white/50">Loading…</p>;

  const people = mine.people;
  const guesses = mine.rows.filter((r) => (r.payload as { kind?: string }).kind === "predict");
  const isPairs = target.type === "values_tension" || target.type === "word_choice";

  // What actually happened.
  let truth: { label: string; correct: (g: { picks?: Record<string, string>; pick?: string }) => boolean | null }[] = [];
  if (isPairs) {
    const pairs = (target.config as PairExerciseConfig).pairs ?? [];
    truth = pairs.map((p) => {
      let left = 0;
      let right = 0;
      for (const r of theirs.rows) {
        if ((r.payload as { pairId?: string }).pairId !== p.id) continue;
        const choice = (r.payload as { choice?: string }).choice;
        if (choice === "left") left++;
        else if (choice === "right") right++;
      }
      const winner = left === right ? null : left > right ? "left" : "right";
      return {
        label: `${p.left} vs ${p.right}  →  ${winner === null ? "tied" : winner === "left" ? p.left : p.right} (${left}–${right})`,
        correct: (g) => (winner === null ? null : g.picks?.[p.id] === winner),
      };
    });
  } else {
    const items =
      target.type === "priority_ranking"
        ? (target.config as PriorityRankingConfig).items
        : target.type === "point_allocation"
          ? (target.config as PointAllocationConfig).items
          : (target.config as QuestionItemConfig).items ?? [];
    const top =
      target.type === "point_allocation"
        ? pointsGrid(items, theirs.rows)[0]?.item
        : rankingGrid(items, theirs.rows)[0]?.item;
    truth = [{ label: top ? `Came out on top: ${top.label}` : "No result yet", correct: (g) => (top ? g.pick === top.id : null) }];
  }

  const rows = people.map((person: Person) => {
    const row = guesses.find((g) => g.attendeeId === person.id);
    const g = (row?.payload ?? {}) as { picks?: Record<string, string>; pick?: string };
    const marks = row ? truth.map((t) => t.correct(g)) : [];
    const scored = marks.filter((m) => m !== null);
    const right = scored.filter(Boolean).length;
    return { person, row: Boolean(row), marks, right, of: scored.length };
  });
  const answered = rows.filter((r) => r.row && r.of > 0);
  const roomScore = answered.length ? Math.round((answered.reduce((a, r) => a + r.right / r.of, 0) / answered.length) * 100) : null;
  const best = [...answered].sort((a, b) => b.right / b.of - a.right / a.of)[0];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      {roomScore !== null && (
        <div className="rounded-2xl border border-brand/60 bg-brand/10 px-6 py-5">
          <p className="text-base font-semibold uppercase tracking-[0.18em] text-brand">How well the room read itself</p>
          <p className="mt-2 text-7xl font-light tabular-nums">{roomScore}%</p>
          {best && best.of > 0 && (
            <p className="mt-2 text-2xl text-white/75">
              Best read of the room: {showNames ? best.person.name : best.person.initial} ({best.right} of {best.of})
            </p>
          )}
        </div>
      )}

      <div className="rounded-2xl bg-black/20 p-5">
        <div className="grid items-center gap-x-3 gap-y-3" style={{ gridTemplateColumns: `minmax(240px,2fr) repeat(${Math.max(people.length, 1)}, minmax(48px,1fr))` }}>
          <span className="text-sm font-semibold uppercase tracking-wide text-white/45">What the room actually did</span>
          {people.map((p) => (
            <span key={p.id} className="flex flex-col items-center gap-1 text-sm text-white/70">
              <Dot person={p} size={30} />
              {showNames && <span className="max-w-24 truncate">{p.name}</span>}
            </span>
          ))}
          {truth.map((t, i) => (
            <Fragment3 key={i} label={t.label}>
              {rows.map((r) => (
                <span key={r.person.id} className="flex justify-center text-3xl">
                  {!r.row ? <span className="text-white/25">–</span> : r.marks[i] === null ? <span className="text-white/35">–</span> : r.marks[i] ? <span className="text-emerald-300"><CheckIcon /></span> : <span className="text-red-300"><CrossIcon /></span>}
                </span>
              ))}
            </Fragment3>
          ))}
        </div>
      </div>
    </div>
  );
}

function Fragment3({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span className="border-t border-white/10 pt-2 text-2xl leading-snug">{label}</span>
      {children}
    </>
  );
}
