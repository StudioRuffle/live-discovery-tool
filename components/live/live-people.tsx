"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { setExerciseReveal } from "@/app/facilitator/actions";
import { PresentProvider, usePresent } from "./present";
import { ScorecardMaster } from "./scorecard-master";
import { SplitSides } from "./split-sides";
import { CommentsToggle, type CommentItem } from "./comments-toggle";
import { SeatsRoom } from "./seats-room";
import { BoardView } from "./board-view";
import { ProfilePreview } from "./personality-panel";
import { seatLayout } from "@/lib/seats";
import { splitLabel } from "@/components/discovery/option-label";
import { whoHasAnswered, type PeopleData, type Person } from "@/lib/live/people";
import {
  biggestMapSplit,
  biggestPointsSplit,
  biggestRankingSplit,
  biggestScaleSplit,
  biggestSideSplit,
  mapDots,
  pointsGrid,
  rankingGrid,
  sidesByItem,
  type Split,
} from "@/lib/live/splits";
import type {
  Exercise,
  PairExerciseConfig,
  PerceptualMapConfig,
  PointAllocationConfig,
  PriorityRankingConfig,
  QuestionItemConfig,
  SacredCowsConfig,
  StageReactionConfig,
  VisualReactionConfig,
} from "@/lib/types";
import { CheckIcon } from "@/components/discovery/check-icon";

// The live room screen: lock in, then reveal together; who said what; and a
// prompt for the biggest split. Everything here is for the facilitator's
// (projected) screen, never the attendees'.

const NamesContext = createContext(true);

// Whether the facilitator has names switched on for the room screen.
export function useShowNames(): boolean {
  return useContext(NamesContext);
}
const POLL_MS = 3000;

export function usePeople(exerciseId: string): PeopleData | null {
  const [data, setData] = useState<PeopleData | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/people/${exerciseId}`, { cache: "no-store" });
        if (!res.ok) return;
        const next = (await res.json()) as PeopleData;
        if (!cancelled) setData(next);
      } catch {
        // a missed poll is fine, the next one catches up
      }
    }
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [exerciseId]);
  return data;
}

// Wraps a live deck: holds the Names on/off switch shared by every card.
export function LiveDeckFrame({ children }: { children: React.ReactNode }) {
  return (
    <PresentProvider>
      <FrameInner>{children}</FrameInner>
    </PresentProvider>
  );
}

function FrameInner({ children }: { children: React.ReactNode }) {
  const { names, setNames, setPresent } = usePresent();
  return (
    <NamesContext.Provider value={names}>
      <div className="mb-3 flex items-center justify-end gap-3 text-sm text-white/60">
        <button
          type="button"
          onClick={() => setPresent(true)}
          className="rounded-xl glass px-4 py-1.5 font-medium text-white/80"
        >
          Present
        </button>
        <span>Show names on screen</span>
        <button
          type="button"
          role="switch"
          aria-checked={names}
          onClick={() => setNames(!names)}
          className={`rounded-xl px-4 py-1.5 font-semibold transition ${names ? "glass-btn" : "glass text-white/70"}`}
        >
          {names ? "Names on" : "Names off"}
        </button>
      </div>
      {children}
    </NamesContext.Provider>
  );
}

export function Dot({ person, size = 28 }: { person: Person; size?: number }) {
  return (
    <span
      title={person.name}
      className="grid shrink-0 place-items-center rounded-full font-bold text-black"
      style={{ background: person.color, width: size, height: size, fontSize: size * 0.4 }}
    >
      {person.initial}
    </span>
  );
}

function Chip({ person, extra, small }: { person: Person; extra?: string; small?: boolean }) {
  const names = useContext(NamesContext);
  return (
    <span className={`glass-still inline-flex items-center gap-2 rounded-xl py-0.5 pl-0.5 pr-3 ${small ? "text-base" : "text-lg"}`}>
      <Dot person={person} size={small ? 24 : 28} />
      {names && <span>{person.name}</span>}
      {extra && <span className="text-white/60">{extra}</span>}
    </span>
  );
}

function ChipList({ ids, people, small }: { ids: string[]; people: Person[]; small?: boolean }) {
  if (ids.length === 0) return <span className="text-lg text-white/30">no one</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {ids.map((id) => {
        const p = people.find((x) => x.id === id);
        return p ? <Chip key={id} person={p} small={small} /> : null;
      })}
    </span>
  );
}

function SplitBanner({ split }: { split: Split | null }) {
  const { present } = usePresent();
  if (!split) return null;
  return (
    <div className={`rounded-2xl border border-brand/60 bg-brand/10 ${present ? "px-8 py-5" : "px-6 py-5"}`}>
      <p className={`font-semibold uppercase tracking-[0.18em] text-brand ${present ? "text-base" : "text-sm"}`}>Insight from the data</p>
      <p className={`mt-2 font-medium leading-tight ${present ? "text-4xl" : "text-3xl"}`}>{split.title}</p>
      {!present && <p className="mt-2 text-xl leading-snug text-white/75">{split.detail}</p>}
    </div>
  );
}

// --- who said what, by kind of exercise ------------------------------------

function SidesView({
  items,
  groupedRows,
  options,
  labels,
  people,
}: {
  items: { id: string; label: string }[];
  groupedRows: ReturnType<typeof sidesByItem>;
  options: string[];
  labels: Record<string, string>;
  people: Person[];
}) {
  return (
    <div className="flex flex-col gap-8">
      {groupedRows.map(({ item, byOption, notes }) => {
        const total = options.reduce((n, o) => n + byOption[o].length, 0);
        return (
          <div key={item.id} className="flex flex-col gap-6 rounded-3xl bg-black/20 p-7">
            <p className="text-balance text-3xl font-medium leading-snug">{item.label}</p>
            <SplitSides
              compact
              total={total}
              sides={options.map((o) => ({ key: o, label: labels[o] ?? o, count: byOption[o].length, chips: <ChipList ids={byOption[o]} people={people} small />, comments: commentsFor(byOption[o], notes, people) }))}
            />
          </div>
        );
      })}
      {items.length === 0 && <p className="text-2xl text-white/50">Nothing to show yet.</p>}
    </div>
  );
}

// The comments from the people on one side of a split, each side getting its own.
function commentsFor(ids: string[], notes: Record<string, string>, people: Person[]): CommentItem[] {
  return ids.filter((id) => notes[id]).map((id) => ({ id, text: notes[id], author: people.find((p) => p.id === id)?.name ?? "Someone" }));
}

function PersonHeader({ people, first }: { people: Person[]; first: string }) {
  const names = useContext(NamesContext);
  return (
    <>
      <span className="text-sm font-semibold uppercase tracking-wide text-white/45">{first}</span>
      {people.map((p) => (
        <span key={p.id} className="flex flex-col items-center gap-1 text-sm text-white/70">
          <Dot person={p} size={30} />
          {names && <span className="max-w-24 truncate">{p.name}</span>}
        </span>
      ))}
    </>
  );
}

function RankingView({ config, data }: { config: PriorityRankingConfig; data: PeopleData }) {
  const { present } = usePresent();
  const avg = (ranks: Map<string, number>) => (ranks.size ? [...ranks.values()].reduce((a, b) => a + b, 0) / ranks.size : Infinity);
  // Highest average position first, so the room's order reads top to bottom.
  const grid = [...rankingGrid(config.items, data.rows)].sort((a, b) => avg(a.ranks) - avg(b.ranks));
  const who = data.people.filter((p) => data.rows.some((r) => r.attendeeId === p.id));
  const cols = `minmax(220px,1.8fr) repeat(${Math.max(who.length, 1)}, minmax(${present ? 64 : 56}px,1fr))`;
  return (
    <div className="grid items-center gap-x-3 gap-y-2 rounded-2xl bg-black/20 p-5" style={{ gridTemplateColumns: cols }}>
      <PersonHeader people={who} first="Averaged order, best first" />
      {grid.map((line) => (
        <FragmentRow key={line.item.id} label={line.item.label}>
          {who.map((p) => {
            const rank = line.ranks.get(p.id);
            return (
              <span key={p.id} className="flex justify-center">
                {rank ? (
                  <span
                    className="grid h-9 w-9 place-items-center rounded-full text-lg font-bold"
                    style={{ background: rank === 1 ? p.color : "rgba(255,255,255,0.08)", color: rank === 1 ? "#000" : "inherit" }}
                  >
                    {rank}
                  </span>
                ) : (
                  <span className="text-white/25">–</span>
                )}
              </span>
            );
          })}
        </FragmentRow>
      ))}
    </div>
  );
}

function FragmentRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span className="border-t border-white/10 pt-2 text-xl leading-snug">{label}</span>
      {children}
    </>
  );
}

function PointsView({ config, data }: { config: PointAllocationConfig; data: PeopleData }) {
  const grid = pointsGrid(config.items, data.rows);
  const who = data.people.filter((p) => data.rows.some((r) => r.attendeeId === p.id));
  const cols = `minmax(220px,1.8fr) repeat(${Math.max(who.length, 1)}, minmax(56px,1fr))`;
  const max = Math.max(1, ...grid.flatMap((l) => [...l.points.values()]));
  return (
    <div className="grid items-end gap-x-3 gap-y-2 rounded-2xl bg-black/20 p-5" style={{ gridTemplateColumns: cols }}>
      <PersonHeader people={who} first="Points each person gave" />
      {grid.map((line) => (
        <FragmentRow key={line.item.id} label={`${line.item.label}  ·  ${line.total} total`}>
          {who.map((p) => {
            const pts = line.points.get(p.id) ?? 0;
            return (
              <span key={p.id} className="flex flex-col items-center gap-1">
                <span className="text-lg font-bold tabular-nums">{pts}</span>
                <span className="w-full rounded-sm" style={{ height: 6, background: p.color, opacity: pts ? 1 : 0.15, width: `${Math.max(6, (pts / max) * 100)}%` }} />
              </span>
            );
          })}
        </FragmentRow>
      ))}
    </div>
  );
}

// The room screen for points: each option as one bar, built from every person's share in
// their own colour, longest first, with the average each person gave as the big number.
function PointsBars({ config, data }: { config: PointAllocationConfig; data: PeopleData }) {
  const names = useContext(NamesContext);
  const grid = pointsGrid(config.items, data.rows);
  const who = data.people.filter((p) => data.rows.some((r) => r.attendeeId === p.id));
  const count = Math.max(1, who.length);
  const lines = [...grid].sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...lines.map((l) => l.total));
  return (
    <div className="flex flex-col gap-6 rounded-3xl bg-black/20 p-7">
      <p className="text-lg text-white/55">
        Average out of {config.totalPoints ?? 100} each person gave. Each colour is one person.
      </p>
      <ul className="flex flex-col gap-4">
        {lines.map((line) => {
          const { title, detail } = splitLabel(line.item.label);
          return (
            <li key={line.item.id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-x-8">
              <p className="min-w-0 text-balance leading-snug">
                <span className="block text-2xl font-medium text-white">{title}</span>
                {detail && <span className="mt-0.5 block text-lg text-white/55">{detail}</span>}
              </p>
              <div className="flex h-8 w-full gap-px overflow-hidden rounded-full bg-white/[0.07]">
                {who.map((p) => {
                  const pts = line.points.get(p.id) ?? 0;
                  return pts > 0 ? <span key={p.id} title={`${p.name}: ${pts}`} className="h-full transition-[width] duration-500" style={{ width: `${(pts / max) * 100}%`, background: p.color }} /> : null;
                })}
              </div>
              <p className="w-24 text-right text-5xl font-light tabular-nums text-white">{Math.round(line.total / count)}</p>
            </li>
          );
        })}
      </ul>
      {names && (
        <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 pt-5 text-lg text-white/65">
          {who.map((p) => (
            <li key={p.id} className="inline-flex items-center gap-2">
              <Dot person={p} size={22} />
              {p.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MapView({ config, data }: { config: PerceptualMapConfig; data: PeopleData }) {
  const grid = mapDots(config.competitors, data.rows);
  const [selected, setSelected] = useState<string | null>(null);
  const names = useContext(NamesContext);
  const current = grid.find((g) => g.competitor.id === selected) ?? grid[0];
  if (!current) return null;
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-black/20 p-5">
      <div className="flex flex-wrap gap-2">
        {grid.map((g) => (
          <button
            key={g.competitor.id}
            type="button"
            onClick={() => setSelected(g.competitor.id)}
            className={`rounded-xl px-4 py-1.5 text-lg font-semibold transition ${g.competitor.id === current.competitor.id ? "glass-btn" : "glass text-white/70"}`}
          >
            {g.competitor.name}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center text-2xl text-white/70">{config.yAxis.top}</div>
      <div className="flex items-stretch gap-3">
        <div className="flex items-center text-2xl text-white/70 [writing-mode:vertical-rl] rotate-180">{config.xAxis.left}</div>
        <div className="relative aspect-[16/10] flex-1 rounded-lg bg-black/25">
          <div className="absolute left-1/2 top-0 h-full w-px bg-white/15" />
          <div className="absolute left-0 top-1/2 h-px w-full bg-white/15" />
          {current.dots.map((d) => {
            const p = data.people.find((x) => x.id === d.personId);
            return p ? (
              <div key={d.personId} className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1" style={{ left: `${d.x * 100}%`, top: `${(1 - d.y) * 100}%` }}>
                <Dot person={p} size={32} />
                {names && <span className="rounded bg-black/50 px-1.5 text-sm">{p.name}</span>}
              </div>
            ) : null;
          })}
        </div>
        <div className="flex items-center text-2xl text-white/70 [writing-mode:vertical-rl]">{config.xAxis.right}</div>
      </div>
      <div className="flex items-center justify-center text-2xl text-white/70">{config.yAxis.bottom}</div>
    </div>
  );
}

function ChoiceView({ rows, people, options }: { rows: PeopleData["rows"]; people: Person[]; options: string[] }) {
  // Every option the room could pick gets a side, even with no votes, in the order they were written.
  const byAnswer = new Map<string, string[]>(options.map((o) => [o, []]));
  const notes: Record<string, string> = {};
  for (const r of rows) {
    const payload = r.payload as { value?: unknown; text?: unknown; note?: unknown };
    // The saved text has the person's comment tacked on ("Option — comment"), so the option itself is `value`.
    let answer = String(payload.value ?? payload.text ?? "").trim();
    if (!answer) continue;
    // An answer is saved as the option's wording at the time. If the option's wording was edited afterwards,
    // keep the answer with the same title ("Title - detail") instead of showing the old wording as its own side.
    if (!byAnswer.has(answer) && answer.includes(" - ")) {
      const title = answer.split(" - ")[0].trim();
      const same = options.filter((o) => o.includes(" - ") && o.split(" - ")[0].trim() === title);
      if (same.length === 1) answer = same[0];
    }
    byAnswer.set(answer, [...(byAnswer.get(answer) ?? []), r.attendeeId]);
    const note = String(payload.note ?? "").trim();
    if (note) notes[r.attendeeId] = note;
  }
  const total = [...byAnswer.values()].reduce((n, ids) => n + ids.length, 0);
  return (
    <div className="rounded-3xl bg-black/20 p-8">
      <SplitSides
        total={total}
        sides={[...byAnswer.entries()].map(([answer, ids]) => ({
          key: answer,
          label: answer,
          count: ids.length,
          chips: <ChipList ids={ids} people={people} />,
          comments: commentsFor(ids, notes, people),
        }))}
      />
    </div>
  );
}

// What sits under a card's usual results once they're revealed.
function PeopleView({ exercise, data }: { exercise: Pick<Exercise, "type" | "config">; data: PeopleData }) {
  const { people, rows } = data;
  const { present } = usePresent();
  const cfg = exercise.config as unknown;

  if (exercise.type === "values_tension" || exercise.type === "word_choice") {
    const pairs = (cfg as PairExerciseConfig).pairs ?? [];
    const items = pairs.map((p) => ({ id: p.id, label: `${p.left}  vs  ${p.right}` }));
    const grouped = sidesByItem(items, rows, (p) => p.pairId as string | undefined, (p) => p.choice as string | undefined, ["left", "right"]);
    const split = biggestSideSplit(grouped, ["left", "right"], { left: "left", right: "right" }, people, (id) => {
      const pair = pairs.find((p) => p.id === id);
      return { left: pair?.left ?? "left", right: pair?.right ?? "right" };
    });
    return (
      <>
        <SplitBanner split={split} />
        <div className="flex flex-col gap-8">
          {grouped.map(({ item, byOption, notes }, i) => (
            <div key={item.id} className="flex flex-col gap-6 rounded-3xl bg-black/20 p-7">
              <SplitSides
                compact={pairs.length > 1}
                total={byOption.left.length + byOption.right.length}
                sides={[
                  { key: "left", label: pairs[i]?.left ?? "Left", count: byOption.left.length, chips: <ChipList ids={byOption.left} people={people} small={pairs.length > 1} />, comments: commentsFor(byOption.left, notes, people) },
                  { key: "right", label: pairs[i]?.right ?? "Right", count: byOption.right.length, chips: <ChipList ids={byOption.right} people={people} small={pairs.length > 1} />, comments: commentsFor(byOption.right, notes, people) },
                ]}
              />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (exercise.type === "visual_reaction" || exercise.type === "journey_stage_reaction") {
    const isVisual = exercise.type === "visual_reaction";
    const c = cfg as VisualReactionConfig & StageReactionConfig;
    const items = isVisual
      ? (c.images ?? []).map((i, n) => ({ id: i.id, label: i.label?.trim() || `Image ${n + 1}` }))
      : (c.stages ?? []).map((s) => ({ id: s.id, label: s.label }));
    const up = c.upLabel || "Yes";
    const down = c.downLabel || "No";
    const grouped = sidesByItem(items, rows, (p) => (p.imageId ?? p.itemId) as string | undefined, (p) => p.reaction as string | undefined, ["up", "down"]);
    const labels = { up, down };
    if (isVisual && present) {
      return <BoardView images={c.images ?? []} rows={rows} upLabel={up} downLabel={down} renderPeople={(ids) => <ChipList ids={ids} people={people} small />} />;
    }
    return (
      <>
        <SplitBanner split={biggestSideSplit(grouped, ["up", "down"], labels, people)} />
        <SidesView items={items} groupedRows={grouped} options={["up", "down"]} labels={labels} people={people} />
      </>
    );
  }

  if (exercise.type === "sacred_cows") {
    const items = ((cfg as SacredCowsConfig).items ?? []).map((i) => ({ id: i.id, label: i.label }));
    const options = ["keep", "flexible", "kill"];
    const labels = { keep: "Keep", flexible: "Flexible", kill: "Kill" };
    const grouped = sidesByItem(items, rows, (p) => p.itemId as string | undefined, (p) => p.verdict as string | undefined, options);
    return (
      <>
        <SplitBanner split={biggestSideSplit(grouped, options, labels, people)} />
        <SidesView items={items} groupedRows={grouped} options={options} labels={labels} people={people} />
      </>
    );
  }

  if (exercise.type === "priority_ranking") {
    const config = cfg as PriorityRankingConfig;
    return (
      <>
        <SplitBanner split={biggestRankingSplit(rankingGrid(config.items, rows), people)} />
        <RankingView config={config} data={data} />
      </>
    );
  }

  if (exercise.type === "point_allocation") {
    const config = cfg as PointAllocationConfig;
    return (
      <>
        {!(config.display === "scorecard" && present) && !(config.display === "seats" && present) && <SplitBanner split={biggestPointsSplit(pointsGrid(config.items, rows), people)} />}
        {config.display === "scorecard" && present ? <ScorecardMaster config={config} rows={rows} /> : config.display === "seats" && present && seatLayout(config.totalPoints) ? <SeatsRoom config={config} rows={rows} /> : present ? <PointsBars config={config} data={data} /> : <PointsView config={config} data={data} />}
      </>
    );
  }

  if (exercise.type === "perceptual_map") {
    const config = cfg as PerceptualMapConfig;
    return (
      <>
        <SplitBanner split={biggestMapSplit(mapDots(config.competitors, rows), people)} />
        <MapView config={config} data={data} />
      </>
    );
  }

  if (exercise.type === "question") {
    const q = cfg as QuestionItemConfig;
    if (q.kind === "scale") return <SplitBanner split={biggestScaleSplit(rows, people)} />;
    if (q.kind === "choice") return <ChoiceView rows={rows} people={people} options={q.options ?? []} />;
  }
  return null;
}

// --- what the room is looking at on their phones --------------------------

const pill = "glass-still rounded-xl px-4 py-2 text-xl";

// A one-line description of what people are doing, plus a read-only picture of
// the choices in front of them, for the big screen while the room answers.
export function WhatTheySee({ exercise }: { exercise: Pick<Exercise, "type" | "config"> & { id?: string } }) {
  const cfg = exercise.config as unknown;
  let caption = "";
  let preview: React.ReactNode = null;

  if (exercise.type === "question") {
    const q = cfg as QuestionItemConfig;
    if (q.kind === "choice") {
      caption = "Everyone is picking one on their phone";
      preview = (
        <div className="flex flex-wrap justify-center gap-3">
          {(q.options ?? []).map((o) => (
            <span key={o} className={pill}>{o}</span>
          ))}
        </div>
      );
    } else if (q.kind === "scale") {
      caption = "Everyone is dragging a dot along a scale on their phone";
      preview = (
        <div className="flex w-full max-w-2xl items-center gap-4 text-2xl text-white/80">
          <span className="flex-1 text-right">{q.minLabel || "1"}</span>
          <span className="h-1.5 w-40 rounded-full bg-white/25" />
          <span className="flex-1 text-left">{q.maxLabel || String(q.scaleMax ?? 5)}</span>
        </div>
      );
    } else if (q.kind === "text") {
      caption = "Everyone is typing an answer on their phone";
    } else if (q.kind === "personality" && exercise.id) {
      caption = "Everyone is checking this against their own view on their phone";
      preview = <ProfilePreview exerciseId={exercise.id} />;
    }
  } else if (exercise.type === "values_tension" || exercise.type === "word_choice") {
    caption = "Everyone is picking a side for each pair on their phone";
    preview = (
      <div className="flex flex-col gap-3">
        {((cfg as PairExerciseConfig).pairs ?? []).map((p) => (
          <div key={p.id} className="flex items-center justify-center gap-4 text-2xl">
            <span className={pill}>{p.left}</span>
            <span className="text-white/40">or</span>
            <span className={pill}>{p.right}</span>
          </div>
        ))}
      </div>
    );
  } else if (exercise.type === "point_allocation") {
    const c = cfg as PointAllocationConfig;
    caption = `Everyone is spreading ${c.totalPoints ?? 100} points across these on their phone`;
    preview = (
      <div className="flex flex-wrap justify-center gap-3">
        {(c.items ?? []).map((i) => (
          <span key={i.id} className={pill}>{i.label}</span>
        ))}
      </div>
    );
  } else if (exercise.type === "priority_ranking") {
    caption = "Everyone is putting these in order on their phone";
    preview = (
      <div className="flex flex-wrap justify-center gap-3">
        {((cfg as PriorityRankingConfig).items ?? []).map((i) => (
          <span key={i.id} className={pill}>{i.label}</span>
        ))}
      </div>
    );
  } else if (exercise.type === "perceptual_map") {
    const c = cfg as PerceptualMapConfig;
    caption = "Everyone is placing each event on the map on their phone";
    preview = (
      <div className="flex flex-col items-center gap-3 text-2xl text-white/80">
        <span>
          {c.xAxis.left} <span className="text-white/35">←  →</span> {c.xAxis.right}
        </span>
        <span>
          {c.yAxis.top} <span className="text-white/35">↑ ↓</span> {c.yAxis.bottom}
        </span>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {c.competitors.map((x) => (
            <span key={x.id} className={pill}>{x.name}</span>
          ))}
        </div>
      </div>
    );
  } else if (exercise.type === "sacred_cows") {
    caption = "Everyone is choosing Keep, Flexible or Kill for each one on their phone";
    preview = (
      <div className="flex flex-wrap justify-center gap-3">
        {((cfg as SacredCowsConfig).items ?? []).map((i) => (
          <span key={i.id} className={pill}>{i.label}</span>
        ))}
      </div>
    );
  } else if (exercise.type === "journey_stage_reaction") {
    const c = cfg as StageReactionConfig;
    caption = `Everyone is tapping "${c.upLabel || "Yes"}" or "${c.downLabel || "No"}" for each moment on their phone`;
    preview = (
      <div className="flex flex-wrap justify-center gap-3">
        {(c.stages ?? []).map((s) => (
          <span key={s.id} className={pill}>{s.label}</span>
        ))}
      </div>
    );
  } else if (exercise.type === "visual_reaction") {
    const c = cfg as VisualReactionConfig;
    caption = `Everyone is tapping "${c.upLabel || "Yes"}" or "${c.downLabel || "No"}" for each image on their phone`;
    preview = (
      <div className="flex flex-wrap justify-center gap-4">
        {(c.images ?? []).slice(0, 8).map((img) =>
          img.mediaType === "video" ? (
            <video key={img.id} src={img.url} autoPlay muted loop playsInline className={(c.images ?? []).length === 1 ? "aspect-video w-full max-w-2xl rounded-2xl object-contain" : "h-36 w-52 rounded-xl object-cover"} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- facilitator-uploaded gallery image
            <img key={img.id} src={img.url} alt={img.label ?? ""} className={(c.images ?? []).length === 1 ? "aspect-video w-full max-w-2xl rounded-2xl object-contain" : "h-36 w-52 rounded-xl object-cover"} />
          )
        )}
      </div>
    );
  }

  if (!caption) return null;
  return (
    <div className="flex flex-col items-center gap-5">
      <p className="text-xl font-medium text-brand">{caption}</p>
      {preview}
    </div>
  );
}

// --- lock in, then reveal together -----------------------------------------

type CardExercise = Pick<Exercise, "id" | "type" | "config" | "reveal_state">;

// Write & Vote and Predict the room run their own staging, so they aren't gated here.
// Items whose per-person view already includes the totals.
const PEOPLE_FIRST = new Set([
  "values_tension",
  "word_choice",
  "visual_reaction",
  "journey_stage_reaction",
  "sacred_cows",
  "priority_ranking",
  "point_allocation",
]);

function isSelfGated(exercise: CardExercise): boolean {
  if (exercise.type !== "question") return false;
  return (exercise.config as QuestionItemConfig).kind === "wall";
}

export function LiveCard({ exercise, prompt, detail, releases, children }: { exercise: CardExercise; prompt: string; detail?: string; releases?: string[]; children: React.ReactNode }) {
  const data = usePeople(exercise.id);
  const [revealed, setRevealed] = useState(exercise.reveal_state === "revealed");
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { present, liveResults } = usePresent();

  const reveal = useCallback(async () => {
    setError(null);
    try {
      await setExerciseReveal(exercise.id, true);
      setRevealed(true);
      // Any hold screen waiting behind this question lets the room carry on now.
      await Promise.all((releases ?? []).map((id) => setExerciseReveal(id, true).catch(() => {})));
    } catch {
      setError("Couldn't reveal. Try again.");
    } finally {
      setLeaving(false);
    }
  }, [exercise.id, releases]);

  // A quick transition (about a second in all): the waiting screen drops away,
  // then the results rise in together.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  function startReveal() {
    setLeaving(true);
    timer.current = setTimeout(() => reveal(), 300);
  }

  async function hideAgain() {
    try {
      await setExerciseReveal(exercise.id, false);
      setRevealed(false);
    } catch {
      setError("Couldn't hide the results.");
    }
  }

  if (isSelfGated(exercise)) return <>{children}</>;

  if (!revealed && !liveResults) {
    const answered = data ? whoHasAnswered(exercise, data.rows) : new Set<string>();
    const people = data?.people ?? [];
    const allIn = people.length > 0 && answered.size >= people.length;
    return (
      <div className={`mx-auto flex max-w-4xl flex-col items-center text-center ${present ? "gap-8 py-2" : "gap-6 py-10"} ${leaving ? "gate-out" : ""}`}>
        <p className={`leading-snug ${present ? "headline mx-auto max-w-4xl text-balance text-5xl text-white" : "text-2xl text-white/70"}`}>{prompt}</p>
        {detail && <p className={`-mt-4 mx-auto max-w-3xl text-balance leading-snug text-white/60 ${present ? "text-2xl" : "text-lg"}`}>{detail}</p>}
        {present && <WhatTheySee exercise={exercise} />}
        {
          <>
            <p className={`font-medium ${present ? "text-3xl" : "text-4xl"}`}>
              {people.length === 0 ? "Waiting for people to join" : allIn ? "Everyone is in" : `${answered.size} of ${people.length} are in`}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {people.map((p) => {
                const done = answered.has(p.id);
                return (
                  <span key={p.id + String(done)} className={`reveal-pop inline-flex items-center gap-2 rounded-xl border ${present ? "px-4 py-2 text-xl" : "px-3 py-1.5 text-lg"} transition ${done ? "border-brand bg-brand/15" : "border-white/20 text-white/50"}`}>
                    <Dot person={p} size={present ? 32 : 26} />
                    <NameText name={p.name} />
                    {done ? <span role="img" aria-label="answered"><CheckIcon /></span> : <span className="text-white/35">…</span>}
                  </span>
                );
              })}
            </div>
            <button type="button" onClick={startReveal} disabled={leaving} className={`group rounded-xl px-8 py-4 text-xl font-medium ${allIn ? "glass-btn" : "glass"}`}><span className="inline-flex items-center gap-3">{allIn ? "Reveal the results" : "Reveal now"}{allIn && <ArrowIcon direction="right" />}</span></button>
          </>
        }
        {error && <p className="text-red-300">{error}</p>}
      </div>
    );
  }

  // On the big screen each item shows one thing, once: the per-person view where
  // that already includes the totals, otherwise the usual results. Showing both
  // put the same chart on screen twice.
  if (present) {
    const kind = exercise.type === "question" ? ((exercise.config as QuestionItemConfig).kind ?? "text") : null;
    const peopleFirst = PEOPLE_FIRST.has(exercise.type) || (exercise.type === "question" && kind === "choice");
    const own = exercise.type === "question" && !peopleFirst; // text/scale panels carry their own heading
    const noAnswers = !data || data.rows.length === 0;
    return (
      <div className="reveal-pop flex flex-col gap-10">
        {!own && <p className="headline mx-auto max-w-4xl text-balance text-center text-4xl leading-snug text-white">{prompt}</p>}
        {peopleFirst ? (
          noAnswers ? (
            <p className="text-center text-2xl text-white/40">No answers yet.</p>
          ) : (
            <PeopleView exercise={exercise} data={data} />
          )
        ) : (
          children
        )}
        {error && <p className="text-red-300">{error}</p>}
      </div>
    );
  }

  return (
    <div className="reveal-pop flex flex-col gap-6">
      {children}
      {data && <PeopleView exercise={exercise} data={data} />}
      <div className="flex justify-end">
        {revealed && (
          <button type="button" onClick={hideAgain} className="text-sm text-white/40 underline hover:text-white/70">
            Hide results again
          </button>
        )}
      </div>
      {error && <p className="text-red-300">{error}</p>}
    </div>
  );
}

function NameText({ name }: { name: string }) {
  const names = useContext(NamesContext);
  return names ? <span>{name}</span> : null;
}
