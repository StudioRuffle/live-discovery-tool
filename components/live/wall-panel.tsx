"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useState } from "react";
import { setWallStage } from "@/app/facilitator/actions";
import { Dot, useShowNames, usePeople } from "./live-people";
import { usePresent } from "./present";
import { ReferenceLines } from "./reference-lines";
import { PosterCard } from "./poster-card";
import type { QuestionItemConfig } from "@/lib/types";
import { CheckIcon } from "@/components/discovery/check-icon";

// The facilitator's side of Write & Vote: collect ideas, open voting, show results.

type Stage = "write" | "vote" | "results";
const STEPS: { id: Stage; label: string }[] = [
  { id: "write", label: "1 · People write" },
  { id: "vote", label: "2 · Room votes" },
  { id: "results", label: "3 · Results" },
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

export function WallPanel({ exerciseId, config }: { exerciseId: string; config: QuestionItemConfig }) {
  const data = usePeople(exerciseId);
  const showNames = useShowNames();
  const { present } = usePresent();
  const [stageState, setStage] = useState<Stage>(config.stage ?? "write");
  const [error, setError] = useState<string | null>(null);
  // Which poster has been brought up on the results screen (none = the leader).
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // A wall with a pool is a vote on a fixed set of lines, shown as posters. There is nothing to write.
  const pool = config.pool?.length ? config.pool : null;
  const stage: Stage = pool && stageState === "write" ? "vote" : stageState;

  async function go(next: Stage) {
    setError(null);
    const before = stage;
    setStage(next);
    try {
      await setWallStage(exerciseId, next);
    } catch {
      setStage(before);
      setError("Couldn't change the stage. Try again.");
    }
  }

  const people = data?.people ?? [];

  if (pool) {
    const poolVotes = new Map<string, number>();
    const poolVoters = new Set<string>();
    const votersFor = new Map<string, string[]>();
    for (const r of data?.rows ?? []) {
      const p = r.payload as { kind?: string; ideaKey?: string; rank?: number };
      if (p.kind !== "vote" || !p.ideaKey) continue;
      votersFor.set(p.ideaKey, [...(votersFor.get(p.ideaKey) ?? []), r.attendeeId]);
      poolVotes.set(p.ideaKey, (poolVotes.get(p.ideaKey) ?? 0) + (typeof p.rank === "number" ? Math.max(1, (config.votesEach ?? 3) - p.rank + 1) : 1));
      poolVoters.add(r.attendeeId);
    }
    const lines = pool.map((l) => ({ key: `pool:${l.id}`, text: l.text, tone: l.tone, points: poolVotes.get(`pool:${l.id}`) ?? 0 }));
    const inResults = stage === "results";
    const shown = inResults
      ? [...lines].sort((a, b) => b.points - a.points)
      : [...lines].sort((a, b) => hash(a.key + exerciseId) - hash(b.key + exerciseId));
    const top = Math.max(0, ...lines.map((l) => l.points));
    const winners = inResults && top > 0 ? shown.filter((l) => l.points === top) : [];
    const rest = shown.filter((l) => !winners.includes(l));
    const unit = (n: number) => `${n} point${n === 1 ? "" : "s"}`;
    return (
      <div data-wide={present ? "" : undefined} className={`mx-auto flex flex-col ${present ? "max-w-[110rem] gap-8" : "max-w-5xl gap-6"}`}>
        <p className={`text-center leading-snug ${present ? "headline mx-auto max-w-4xl text-balance text-5xl text-white" : "text-2xl text-white/80"}`}>{config.text}</p>
        {present && !inResults && (
          <p className="text-center text-xl text-white/60">
            Pick your top {config.votesEach ?? 3} on your phone
            {people.length > 0 ? ` · ${poolVoters.size} of ${people.length} picked` : ""}
          </p>
        )}
        <div className={present ? "hidden" : "flex flex-wrap items-center gap-3"}>
          {(
            [
              { id: "vote" as Stage, label: "1 · Room picks" },
              { id: "results" as Stage, label: "2 · Results" },
            ]
          ).map((s2) => (
            <button
              key={s2.id}
              type="button"
              onClick={() => go(s2.id)}
              aria-pressed={stage === s2.id}
              className={`rounded-xl px-5 py-2 text-lg font-semibold transition ${stage === s2.id ? "glass-btn" : "glass text-white/70"}`}
            >
              {s2.label}
            </button>
          ))}
          <span className="ml-auto text-lg text-white/60">
            {lines.length} poster{lines.length === 1 ? "" : "s"} · {poolVoters.size} of {people.length || "?"} picked
          </span>
        </div>
        {!inResults && (
          <div className={`flex flex-wrap items-center gap-3 ${present ? "justify-center" : ""}`}>
            {!present && <span className="text-white/50">Picked:</span>}
            {people.map((p) => (
              <span key={p.id} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1 text-lg ${poolVoters.has(p.id) ? "border-brand bg-brand/15" : "border-white/20 text-white/45"}`}>
                <Dot person={p} size={24} />
                {showNames && <span>{p.name}</span>}
                {poolVoters.has(p.id) ? <CheckIcon /> : "…"}
              </span>
            ))}
            <button
              type="button"
              onClick={() => go("results")}
              className={`group ${present ? "" : "ml-auto "}rounded-xl glass-btn px-6 py-3 text-xl font-medium`}
            ><span className="inline-flex items-center gap-3">Show results<ArrowIcon direction="right" /></span></button>
          </div>
        )}
        {error && <p className="text-red-300">{error}</p>}
        {present && inResults && (
          <ResultsFocus
            shown={shown}
            winnerKeys={new Set(winners.map((w) => w.key))}
            focusKey={focusKey}
            onFocus={setFocusKey}
            votersFor={votersFor}
            people={people}
            showNames={showNames}
            unit={unit}
          />
        )}
        {present && !inResults && (
          <ol className={`grid w-full grid-cols-3 gap-4 ${shown.length > 6 ? "lg:grid-cols-4" : "lg:grid-cols-6"}`}>
            {shown.map((l) => (
              <li key={l.key} className={`reveal-pop ${shown.length > 6 ? "mx-auto w-full max-w-[17rem]" : ""}`}>
                <PosterCard text={l.text} tone={l.tone} size="md" />
              </li>
            ))}
          </ol>
        )}
        {!present && winners.length > 0 && (
          <div className="flex flex-wrap items-start justify-center gap-6">
            {winners.map((w) => (
              <div key={w.key} className="reveal-pop flex w-full max-w-xs flex-col items-center gap-4">
                <PosterCard label="On the poster" counter={unit(w.points)} text={w.text} tone={w.tone} size="md" />
              </div>
            ))}
          </div>
        )}
        {!present && (
          <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {rest.map((l) => (
              <li key={l.key} className="reveal-pop flex flex-col gap-2">
                <PosterCard text={l.text} tone={l.tone} size="sm" className={inResults && l.points === 0 ? "opacity-60" : ""} />
                {inResults && <p className="text-center text-lg font-semibold text-white/80">{unit(l.points)}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  const ideas: { key: string; author: string; text: string }[] = [];
  const votesFor = new Map<string, number>();
  const voters = new Set<string>();
  for (const r of data?.rows ?? []) {
    const p = r.payload as { kind?: string; itemId?: string; text?: string; ideaKey?: string; rank?: number };
    if (p.kind === "idea" && p.itemId && p.text) ideas.push({ key: `${r.attendeeId}:${p.itemId}`, author: r.attendeeId, text: p.text });
    if (p.kind === "vote" && p.ideaKey) {
      votesFor.set(p.ideaKey, (votesFor.get(p.ideaKey) ?? 0) + (typeof p.rank === "number" ? Math.max(1, (config.votesEach ?? 3) - p.rank + 1) : 1));
      voters.add(r.attendeeId);
    }
  }
  const writers = new Set(ideas.map((i) => i.author));
  const ordered =
    stage === "results"
      ? [...ideas].sort((a, b) => (votesFor.get(b.key) ?? 0) - (votesFor.get(a.key) ?? 0))
      : [...ideas].sort((a, b) => hash(a.key + exerciseId) - hash(b.key + exerciseId));
  const maxVotes = Math.max(0, ...ordered.map((i) => votesFor.get(i.key) ?? 0));
  const who = stage === "vote" ? voters : writers;

  return (
    <div className={`mx-auto flex max-w-5xl flex-col ${present ? "gap-8" : "gap-6"}`}>
      <p className={`text-center leading-snug ${present ? "headline mx-auto max-w-4xl text-balance text-5xl text-white" : "text-2xl text-white/80"}`}>{config.text}</p>
      {present && stage === "write" && (
        <div className="flex flex-col items-center gap-4">
          <p className="text-xl font-medium text-brand">
            Everyone is {config.blanks?.length ? "completing the sentences" : "writing their ideas"} on their phone
          </p>
          {config.blanks?.length ? (
            <div className="flex flex-col gap-3 text-2xl text-white/80">
              {config.blanks.map((b) => (
                <div key={b} className="flex items-center gap-4">
                  <span className="font-semibold">{b}…</span>
                  <span className="h-1 w-64 rounded-full bg-white/25" />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
      {stage === "write" && config.showAnswersFrom && <ReferenceLines exerciseId={config.showAnswersFrom} />}
      {present && stage === "write" && (
        <p className="text-center text-xl text-white/60">
          {people.length === 0 ? "Waiting for people to join" : `${writers.size} of ${people.length} have written`}
        </p>
      )}
      {present && stage === "vote" && (
        <p className="text-center text-xl text-white/60">
          {config.ranked ? `Pick your top ${config.votesEach ?? 3} on your phone` : "Vote on your phone"}
          {people.length > 0 ? ` · ${voters.size} of ${people.length} voted` : ""}
        </p>
      )}
      <div className={present ? "hidden" : "flex flex-wrap items-center gap-3"}>
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => go(s.id)}
            aria-pressed={stage === s.id}
            className={`rounded-xl px-5 py-2 text-lg font-semibold transition ${stage === s.id ? "glass-btn" : "glass text-white/70"}`}
          >
            {s.label}
          </button>
        ))}
        <span className="ml-auto text-lg text-white/60">
          {ideas.length} idea{ideas.length === 1 ? "" : "s"} · {writers.size} of {people.length || "?"} written · {voters.size} voted
        </span>
      </div>

      {stage !== "results" && (
        <div className={`flex flex-wrap items-center gap-3 ${present ? "justify-center" : ""}`}>
          {!present && <span className="text-white/50">{stage === "write" ? "Written:" : "Voted:"}</span>}
          {people.map((p) => (
            <span key={p.id} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1 text-lg ${who.has(p.id) ? "border-brand bg-brand/15" : "border-white/20 text-white/45"}`}>
              <Dot person={p} size={24} />
              {showNames && <span>{p.name}</span>}
              {who.has(p.id) ? <CheckIcon /> : "…"}
            </span>
          ))}
          <button
            type="button"
            onClick={() => go(stage === "write" ? "vote" : "results")}
            className={`group ${present ? "" : "ml-auto "}rounded-xl glass-btn px-6 py-3 text-xl font-medium`}
          ><span className="inline-flex items-center gap-3">{stage === "write" ? "Open voting" : "Show results"}<ArrowIcon direction="right" /></span></button>
        </div>
      )}

      {error && <p className="text-red-300">{error}</p>}

      {present && stage === "write" ? null : ideas.length === 0 ? (
        <p className="py-10 text-center text-2xl text-white/40">{present ? "Ideas will appear here as people send them." : "The wall is empty. Ideas will appear here as people send them."}</p>
      ) : (
        <>
        {stage === "results" && maxVotes > 0 && (
          <div className="flex flex-col gap-4">
            {ordered
              .filter((i) => (votesFor.get(i.key) ?? 0) === maxVotes)
              .map((idea) => {
                const author = people.find((p) => p.id === idea.author);
                return (
                  <div key={idea.key} className="reveal-pop flex flex-col items-center gap-4 rounded-3xl border-2 border-brand bg-brand/15 px-8 py-10 text-center">
                    <span className="rounded-lg bg-brand px-4 py-1 text-base font-medium uppercase tracking-wide text-ink">Top pick</span>
                    <p className={`font-display leading-tight ${present ? "text-6xl" : "text-4xl"}`}>{idea.text}</p>
                    <p className="text-xl text-white/70">
                      {maxVotes} {config.ranked ? "point" : "vote"}{maxVotes === 1 ? "" : "s"}
                      {showNames && author ? ` · from ${author.name}` : ""}
                    </p>
                  </div>
                );
              })}
          </div>
        )}
        <ol className="grid gap-4 sm:grid-cols-2">
          {ordered.filter((i) => !(stage === "results" && maxVotes > 0 && (votesFor.get(i.key) ?? 0) === maxVotes)).map((idea, index) => {
            const n = votesFor.get(idea.key) ?? 0;
            const winner = stage === "results" && n > 0 && n === maxVotes;
            const author = people.find((p) => p.id === idea.author);
            return (
              <li key={idea.key} className={`reveal-pop flex flex-col gap-3 rounded-2xl border p-5 ${winner ? "border-brand bg-brand/15" : "border-white/15 bg-black/20"}`}>
                <p className={`leading-snug ${present ? "text-3xl" : "text-2xl"}`}>{idea.text}</p>
                {stage === "results" && (
                  <div className="mt-auto flex items-center gap-3 text-lg">
                    <span className="flex gap-1" aria-hidden>
                      {Array.from({ length: n }).map((_, i) => (
                        <span key={i} className="h-3 w-3 rounded-full bg-brand" />
                      ))}
                    </span>
                    <span className="font-semibold">
                      {n} {config.ranked ? "point" : "vote"}{n === 1 ? "" : "s"}
                    </span>
                    {index === 0 && winner && <span className="text-brand">Top pick</span>}
                    {showNames && author && <span className="ml-auto text-sm text-white/45">from {author.name}</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        </>
      )}
    </div>
  );
}

type PoolLine = { key: string; text: string; tone?: string; points: number };

// The poster results on the room screen: the leading poster big, with its points and who picked it,
// and the rest in a row beneath. Tap any of them to bring it up.
function ResultsFocus({
  shown,
  winnerKeys,
  focusKey,
  onFocus,
  votersFor,
  people,
  showNames,
  unit,
}: {
  shown: PoolLine[];
  winnerKeys: Set<string>;
  focusKey: string | null;
  onFocus: (key: string) => void;
  votersFor: Map<string, string[]>;
  people: { id: string; name: string }[];
  showNames: boolean;
  unit: (n: number) => string;
}) {
  const focus = shown.find((l) => l.key === focusKey) ?? shown[0];
  if (!focus) return null;
  const rest = shown.filter((l) => l !== focus);
  const leading = winnerKeys.has(focus.key);
  const voters = (votersFor.get(focus.key) ?? []).map((id) => people.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-center justify-center gap-16">
        <div className="reveal-pop w-[26rem] shrink-0">
          <PosterCard text={focus.text} tone={focus.tone} size="md" label={leading ? "On the poster" : undefined} counter={unit(focus.points)} chosen={leading} quiet={!leading} />
        </div>
        <div className="flex max-w-xl flex-1 flex-col gap-6">
          {leading && <p className="text-base font-semibold uppercase tracking-[0.18em] text-brand">Leading the room</p>}
          <p className="flex items-baseline gap-4">
            <span className="text-9xl font-light leading-none tabular-nums text-brand">{focus.points}</span>
            <span className="text-4xl text-white">{focus.points === 1 ? "point" : "points"}</span>
          </p>
          {voters.length > 0 && (
            <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
              {voters.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-1.5 text-2xl text-white/85">
                  <Dot person={p as never} size={30} />
                  {showNames && <span>{p.name}</span>}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      {rest.length > 0 && (
        <ul className="flex flex-wrap items-start justify-center gap-5">
          {rest.map((l) => (
            <li key={l.key} className="w-52">
              <button
                type="button"
                onClick={() => onFocus(l.key)}
                aria-label={`Bring up: ${l.text}`}
                className="flex w-full flex-col gap-2 rounded-[30px] text-left transition-transform hover:scale-[1.03]"
              >
                <PosterCard text={l.text} tone={l.tone} size="md" quiet className={l.points === 0 ? "opacity-70" : ""} />
                <span className="text-center text-xl font-semibold text-white/80">{unit(l.points)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
