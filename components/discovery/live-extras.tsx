"use client";

import { ArrowIcon } from "./arrow-icon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { submitWithRetry } from "@/lib/submit-with-retry";
import { NavButtons } from "./nav-buttons";
import type {
  Exercise,
  PairExerciseConfig,
  PointAllocationConfig,
  PriorityRankingConfig,
  QuestionItemConfig,
} from "@/lib/types";
import { CheckIcon } from "./check-icon";
import { PosterCard } from "@/components/live/poster-card";

// Two live-room exercises that live inside the question family:
//  - WallInput: "Write & Vote". Everyone writes short ideas, the facilitator
//    opens voting, each phone shows the shuffled, anonymous ideas, people
//    spend their votes, and the facilitator shows the results.
//  - PredictInput: "Predict the room". Before the results are revealed,
//    guess how the room will answer another exercise.
// Both save as ordinary answers, so no database change is needed.

interface Idea {
  key: string; // "<author id>:<idea id>" - how a vote points at an idea
  author: string;
  text: string;
  tone?: string; // poster lines carry a one-word tone of voice
  parts?: string[]; // fill-in-the-blank ideas keep their parts so they can be edited
}

type Stage = "write" | "vote" | "results";

// A stable shuffle, so the wall isn't in the order people typed (which would
// give authors away) but doesn't jump around between refreshes.
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

export function WallInput({
  supabase,
  exercise,
  attendeeId,
  onDone,
  onBack,
  backHidden,
  isLast,
}: {
  supabase: SupabaseClient;
  exercise: Exercise;
  attendeeId: string;
  onDone: () => void;
  onBack: () => void;
  backHidden: boolean;
  isLast: boolean;
}) {
  const cfg = exercise.config as QuestionItemConfig;
  const maxIdeas = cfg.maxIdeas ?? 3;
  const votesEach = cfg.votesEach ?? 3;
  const ranked = cfg.ranked === true || (cfg.pool?.length ?? 0) > 0;
  const blanks = cfg.blanks?.length ? cfg.blanks : null;

  // The poster on show while flicking through a pooled wall, and the poster element so a change can slide in.
  const [viewIndex, setViewIndex] = useState(0);
  const posterRef = useRef<HTMLDivElement>(null);
  const lastIndex = useRef(0);
  // Which way the last move went (1 = on to the next line), so the poster slides in from that side.
  const dirRef = useRef(1);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (lastIndex.current === viewIndex) return;
    lastIndex.current = viewIndex;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    posterRef.current?.animate(
      [
        { opacity: 0, transform: `translateX(${dirRef.current * 36}px)` },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }, [viewIndex]);
  const [rawStage, setStage] = useState<Stage>(cfg.stage ?? "write");
  // A wall with a pool is a vote on a fixed set of lines (shown as posters): nothing to write.
  const [poolLines, setPoolLines] = useState(cfg.pool ?? []);
  const pooled = poolLines.length > 0;
  const stage: Stage = pooled && rawStage === "write" ? "vote" : rawStage;
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [myVotes, setMyVotes] = useState<Set<string>>(new Set());
  // My picks in rank order, and whether I've gone back to change them (poster votes only).
  const [myPicks, setMyPicks] = useState<string[]>([]);
  const [changing, setChanging] = useState(false);
  const [pickOrder, setPickOrder] = useState<string[]>([]);
  // The idea being written now. Each idea is sent on its own; the box then clears for the next.
  const [draft, setDraft] = useState("");
  // Fill-in-the-blank mode: the parts of the idea being written.
  const [parts, setParts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [draftHint, setDraftHint] = useState(false);
  // Which of my sent ideas is being edited (its id, e.g. "idea-2"), if any.
  const [editingId, setEditingId] = useState<string | null>(null);

  // Follows the facilitator: which stage the room is on, and everyone's ideas.
  const refresh = useCallback(async () => {
    const [{ data: ex }, { data: rows }] = await Promise.all([
      supabase.from("exercises").select("config").eq("id", exercise.id).single(),
      supabase.from("responses").select("attendee_id, payload").eq("exercise_id", exercise.id),
    ]);
    const nextConfig = ex?.config as QuestionItemConfig | undefined;
    if (nextConfig?.stage) setStage(nextConfig.stage);
    if (nextConfig?.pool) setPoolLines(nextConfig.pool);
    const list: Idea[] = [];
    const votes = new Set<string>();
    const mine: { key: string; rank: number }[] = [];
    for (const r of rows ?? []) {
      const p = (r.payload ?? {}) as { kind?: string; itemId?: string; text?: string; ideaKey?: string; rank?: number; parts?: string[] };
      if (p.kind === "idea" && p.itemId && p.text) list.push({ key: `${r.attendee_id}:${p.itemId}`, author: r.attendee_id as string, text: p.text, parts: p.parts });
      if (p.kind === "vote" && r.attendee_id === attendeeId && p.ideaKey) {
        votes.add(p.ideaKey);
        mine.push({ key: p.ideaKey, rank: p.rank ?? 99 });
      }
    }
    setIdeas(list);
    setMyVotes(votes);
    setMyPicks(mine.sort((a, b) => a.rank - b.rank).map((m) => m.key));
  }, [supabase, exercise.id, attendeeId]);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const id = setInterval(refresh, 2500);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh]);

  const mine = ideas.filter((i) => i.author === attendeeId);
  const votable = useMemo(() => {
    const source: Idea[] = pooled ? poolLines.map((l) => ({ key: `pool:${l.id}`, author: "", text: l.text, tone: l.tone })) : ideas.filter((i) => i.author !== attendeeId);
    return source.sort((a, b) => hash(a.key + exercise.id) - hash(b.key + exercise.id));
  }, [pooled, poolLines, ideas, attendeeId, exercise.id]);
  const hasSent = mine.length > 0;
  const hasVoted = myVotes.size > 0;
  const canContinue = stage === "results" || hasVoted || (!pooled && !hasSent && stage !== "write");

  async function sendIdea() {
    const text = blanks
      ? blanks.every((_, n) => (parts[n] ?? "").trim())
        ? blanks.map((b, n) => `${b} ${(parts[n] ?? "").trim().replace(/[.\s]+$/, "")}.`).join(" ")
        : ""
      : draft.trim();
    if (!text) {
      setDraftHint(true);
      return;
    }
    setDraftHint(false);
    setBusy(true);
    setError(null);
    try {
      // Editing re-sends under the same id, which replaces the old text. A new
      // idea takes the first idea number this person hasn't used.
      let itemId = editingId;
      if (!itemId) {
        const used = new Set(mine.map((i) => i.key.split(":")[1]));
        let n = 1;
        while (used.has(`idea-${n}`)) n++;
        itemId = `idea-${n}`;
      }
      await submitWithRetry(supabase, "responses", {
        exercise_id: exercise.id,
        attendee_id: attendeeId,
        payload: { kind: "idea", itemId, text, ...(blanks ? { parts: blanks.map((_, n) => (parts[n] ?? "").trim()) } : {}) },
      });
      setDraft("");
      setParts([]);
      setEditingId(null);
      await refresh();
    } catch {
      setError("Couldn't send — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendVotes(keys: string[] = pickOrder) {
    if (keys.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      if (pooled) {
        // A poster vote keeps one row per rank slot, so sending again replaces the earlier pick
        // (a slot with nothing in it is written empty, which counts for nothing).
        for (let n = 0; n < votesEach; n++) {
          const key = keys[n];
          await submitWithRetry(supabase, "responses", {
            exercise_id: exercise.id,
            attendee_id: attendeeId,
            payload: { kind: "vote", itemId: `vote:slot-${n + 1}`, ideaKey: key ?? "", ...(key ? { rank: n + 1 } : {}) },
          });
        }
        setChanging(false);
        // Nothing more to do on a poster vote, so go straight on to the next screen (the hold
        // while the room's votes are tallied) rather than parking on a "your votes are in" page.
        await submitWithRetry(supabase, "responses", {
          exercise_id: exercise.id,
          attendee_id: attendeeId,
          payload: { kind: "wall", text: "(finished)" },
        });
        onDone();
        return;
      } else {
        for (const [n, key] of keys.entries()) {
          await submitWithRetry(supabase, "responses", {
            exercise_id: exercise.id,
            attendee_id: attendeeId,
            payload: { kind: "vote", itemId: `vote:${key}`, ideaKey: key, ...(ranked ? { rank: n + 1 } : {}) },
          });
        }
      }
      await refresh();
    } catch {
      setError("Couldn't send your votes — try again.");
    } finally {
      setBusy(false);
    }
  }

  // The marker row (no item id) is what tells the flow this exercise is finished.
  async function finish() {
    if (!canContinue) {
      setHint(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: exercise.id,
        attendee_id: attendeeId,
        payload: { kind: "wall", text: "(finished)" },
      });
      onDone();
    } catch {
      setError("Couldn't continue — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full glass-field rounded-2xl px-4 py-3 text-base text-white placeholder:text-white/35 outline-none";

  return (
    <div className="flex w-full flex-col gap-6 text-left">
      {stage === "write" && !pooled && (
        <div className="flex flex-col gap-5">
          {mine.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-lg font-semibold text-brand">
                Sent <CheckIcon /> ({mine.length} of {maxIdeas})
              </p>
              <ul className="flex flex-col gap-2 text-white/80">
                {mine.map((i) => {
                  const id = i.key.split(":")[1];
                  return (
                    <li key={i.key} className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${editingId === id ? "glass-on-soft" : "glass-still"}`}>
                      <span className="flex-1">{i.text}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(id);
                          setDraftHint(false);
                          if (blanks) setParts(i.parts ?? []);
                          else setDraft(i.text);
                        }}
                        className="shrink-0 text-sm font-semibold text-brand hover:underline"
                      >
                        Edit
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {mine.length < maxIdeas || editingId ? (
            <div className="glass-still flex flex-col gap-3 rounded-3xl p-5">
              <p className="text-sm font-semibold uppercase tracking-wide text-white/55">
                {editingId ? "Editing your idea" : mine.length === 0 ? "Your idea" : `Idea ${mine.length + 1} of ${maxIdeas}`}
              </p>
              {blanks ? (
                blanks.map((b, n) => (
                  <label key={n} className="flex flex-col gap-1">
                    <span className="text-sm font-semibold text-white/70">{b}…</span>
                    <input
                      type="text"
                      value={parts[n] ?? ""}
                      placeholder="Type here"
                      onChange={(e) => setParts((prev) => blanks.map((_, k) => (k === n ? e.target.value : (prev[k] ?? ""))))}
                      className={inputClass}
                    />
                  </label>
                ))
              ) : (
                <textarea
                  value={draft}
                  rows={2}
                  placeholder="Your idea, in a line or two"
                  onChange={(e) => setDraft(e.target.value)}
                  className={inputClass}
                />
              )}
              <button
                type="button"
                onClick={sendIdea}
                disabled={busy}
                className="group glass-btn flex items-center justify-between gap-6 rounded-xl px-6 py-3 text-base font-normal disabled:opacity-50"
              >
                {busy ? "Sending…" : editingId ? "Save changes" : mine.length === 0 ? "Send idea" : "Send this idea"}
                <ArrowIcon direction="right" />
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setDraft("");
                    setParts([]);
                    setDraftHint(false);
                  }}
                  className="text-sm font-semibold text-white/60 hover:text-white"
                >
                  Cancel
                </button>
              )}
              <p className="text-sm text-white/50">
                {editingId
                  ? "Changing it replaces what's on the wall."
                  : mine.length === 0
                  ? `Send up to ${maxIdeas} ideas, one at a time. They go on a shared wall with no names.`
                  : mine.length + 1 < maxIdeas
                    ? "Send another, or just wait. Voting opens soon."
                    : "That's your last one."}
              </p>
            </div>
          ) : (
            <p className="text-white/60">That&apos;s all {maxIdeas} of your ideas.</p>
          )}

          {mine.length > 0 && <p className="text-white/60">Waiting for the rest of the room. Voting opens soon.</p>}
        </div>
      )}

      {pooled && stage !== "write" && (!hasVoted || changing) && (
        <div className="flex flex-col items-center gap-4">
          <p className="text-center text-white/70">
            {votesEach === 1
              ? "Swipe or tap to flick through poster lines, pick your favourite for EDGE."
              : `Swipe or tap to flick through poster lines, pick your top ${votesEach} for EDGE, best first.`}
          </p>
          {(() => {
            const at = viewIndex % votable.length;
            const current = votable[at];
            if (!current) return null;
            const pickAt = pickOrder.indexOf(current.key);
            const on = pickAt !== -1;
            const full = votesEach > 1 && !on && pickOrder.length >= votesEach;
            const next = () => {
              dirRef.current = 1;
              setViewIndex((i) => (i + 1) % votable.length);
            };
            const prev = () => {
              dirRef.current = -1;
              setViewIndex((i) => (i - 1 + votable.length) % votable.length);
            };
            return (
              // One grid, so the pick button lines up with the card: arrows either side of it on the first row, the button under it on the second.
              <div className="-mx-1.5 grid w-[calc(100%+0.75rem)] grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-x-1 gap-y-4 sm:mx-0 sm:w-full sm:grid-cols-[2rem_minmax(0,18rem)_2rem] sm:justify-center sm:gap-x-6">
                <>
                  <button type="button" onClick={prev} aria-label="Previous line" className="grid h-9 w-8 shrink-0 place-items-center text-white/70 hover:text-white">
                    <ArrowIcon direction="left" />
                  </button>
                  <div
                    ref={posterRef}
                    className="min-w-0"
                    // Swipe the poster sideways to flick between lines; a tap still goes to the next one.
                    style={{ touchAction: "pan-y" }}
                    onTouchStart={(e) => {
                      touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                    }}
                    onTouchEnd={(e) => {
                      const start = touchStart.current;
                      touchStart.current = null;
                      if (!start) return;
                      const dx = e.changedTouches[0].clientX - start.x;
                      const dy = e.changedTouches[0].clientY - start.y;
                      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
                      if (dx < 0) next();
                      else prev();
                    }}
                  >
                    <PosterCard
                      counter={`${at + 1} / ${votable.length}`}
                      text={current.text}
                      tone={current.tone}
                      size="md"
                      onTap={next}
                      chosen={on}
                    />
                  </div>
                  <button type="button" onClick={next} aria-label="Next line" className="grid h-9 w-8 shrink-0 place-items-center text-white/70 hover:text-white">
                    <ArrowIcon direction="right" />
                  </button>
                </>
                {/* Select and send sit together, both the card's width, so the choice and its confirmation read as one step. */}
                <div className="col-start-2 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={full}
                    aria-pressed={on}
                    onClick={() =>
                      setPickOrder((p) => (p.includes(current.key) ? p.filter((k) => k !== current.key) : votesEach === 1 ? [current.key] : [...p, current.key]))
                    }
                    className={`w-full rounded-xl border px-5 py-3 text-base font-medium transition disabled:opacity-35 ${on ? "border-brand/70 bg-brand/10 text-white" : "glass text-white"}`}
                  >
                    {on
                      ? votesEach === 1
                        ? "Your favourite"
                        : `Your number ${pickAt + 1}`
                      : full
                        ? "You've picked them all"
                        : votesEach === 1
                          ? "This is my favourite"
                          : `Add to my top ${votesEach}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendVotes()}
                    disabled={busy || pickOrder.length === 0}
                    className="group flex w-full items-center justify-between gap-3 whitespace-nowrap glass-btn rounded-xl px-4 py-3 text-base font-normal disabled:opacity-40"
                  >
                    {busy ? "Sending…" : votesEach === 1 ? "Send my favourite" : "Send my picks"}
                    <ArrowIcon direction="right" />
                  </button>
                  {changing && (
                    <button type="button" onClick={() => setChanging(false)} disabled={busy} className="text-sm font-medium text-white/60 hover:text-white">
                      Keep my current pick
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {stage === "vote" && !hasVoted && !pooled && (
        <div className="flex flex-col gap-3">
          <p className="text-white/70">
            {ranked ? (
              <>
                Tap your top {votesEach}, best first. The first one you tap is your number 1. You have{" "}
                <span className="font-semibold text-white">{votesEach - pickOrder.length}</span> of {votesEach} picks left.
              </>
            ) : (
              <>
                Tap the ideas you like best. You have <span className="font-semibold text-white">{votesEach - pickOrder.length}</span> of {votesEach} votes left.
              </>
            )}
          </p>
          {votable.length === 0 && <p className="text-white/50">No ideas from others yet.</p>}
          {votable.map((idea) => {
            const on = pickOrder.includes(idea.key);
            const full = !on && pickOrder.length >= votesEach;
            return (
              <button
                key={idea.key}
                type="button"
                disabled={full}
                aria-pressed={on}
                onClick={() =>
                  setPickOrder((prev) => (prev.includes(idea.key) ? prev.filter((k) => k !== idea.key) : [...prev, idea.key]))
                }
                className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-left transition disabled:opacity-35 ${on ? "glass-on-soft" : "glass"}`}
              >
                <span aria-hidden className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border text-sm ${on ? "border-brand bg-brand text-white" : "border-white/25"}`}>
                  {on ? (ranked ? pickOrder.indexOf(idea.key) + 1 : <CheckIcon className="h-3.5 w-3.5" />) : ""}
                </span>
                <span className="text-base leading-snug">{idea.text}</span>
              </button>
            );
          })}
          {mine.length > 0 && <p className="text-sm text-white/40">Your own ideas are hidden here, so you can&apos;t vote for yourself.</p>}
          <button
            type="button"
            onClick={() => void sendVotes()}
            disabled={busy || pickOrder.length === 0}
            className="group mt-1 flex items-center justify-between gap-6 self-end glass-btn rounded-xl px-6 py-3 text-base font-normal disabled:opacity-40"
          >
            {busy ? "Sending…" : "Send my votes"}
            <ArrowIcon direction="right" />
          </button>
        </div>
      )}

      {(stage === "vote" || pooled) && hasVoted && !changing && (
        <div className="flex flex-col gap-2">
          <p className="text-lg font-semibold text-brand">Your votes are in <CheckIcon /></p>
          <p className="text-white/60">Look up at the main screen.</p>
          {pooled && (
            <button
              type="button"
              onClick={() => {
                setPickOrder(myPicks);
                const first = votable.findIndex((v) => v.key === myPicks[0]);
                setViewIndex(first === -1 ? 0 : first);
                setChanging(true);
              }}
              className="mt-2 self-start rounded-xl glass px-5 py-3 text-base font-medium text-white"
            >
              Change my pick
            </button>
          )}
        </div>
      )}

      {stage === "results" && !pooled && (
        <div className="flex flex-col gap-2">
          <p className="text-lg font-semibold text-brand">That&apos;s the wall</p>
          <p className="text-white/60">The results are on the main screen.</p>
        </div>
      )}

      {draftHint && stage === "write" && <p className="text-sm text-brand">{blanks ? "Fill in both parts first." : "Write your idea first."}</p>}
      {hint && !canContinue && stage === "write" && !hasSent && <p className="text-sm text-brand">Send at least one idea first.</p>}
      {hint && !canContinue && (hasSent || stage !== "write") && <p className="text-sm text-brand">Hold on, the room isn&apos;t finished yet.</p>}
      {error && <p className="text-sm text-red-300">{error}</p>}

      <NavButtons
        onBack={onBack}
        backHidden={backHidden}
        backDisabled={busy}
        onNext={finish}
        nextDisabled={busy}
        nextReady={canContinue}
        nextLabel={isLast ? "Finish" : "Continue"}
      />
    </div>
  );
}

// --- Predict the room --------------------------------------------------------

export function PredictInput({
  supabase,
  exercise,
  items,
  attendeeId,
  onDone,
  onBack,
  backHidden,
  isLast,
}: {
  supabase: SupabaseClient;
  exercise: Exercise;
  items: Exercise[];
  attendeeId: string;
  onDone: () => void;
  onBack: () => void;
  backHidden: boolean;
  isLast: boolean;
}) {
  const cfg = exercise.config as QuestionItemConfig;
  const target = items.find((i) => i.id === cfg.targetExerciseId);
  const [sides, setSides] = useState<Record<string, "left" | "right">>({});
  const [top, setTop] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState(false);

  const isPairs = target?.type === "values_tension" || target?.type === "word_choice";
  const pairs = isPairs ? ((target!.config as PairExerciseConfig).pairs ?? []) : [];
  const options: { id: string; label: string }[] = !target || isPairs
    ? []
    : target.type === "priority_ranking"
      ? (target.config as PriorityRankingConfig).items ?? []
      : target.type === "point_allocation"
        ? (target.config as PointAllocationConfig).items ?? []
        : (target.config as QuestionItemConfig).items ?? [];

  const complete = !target ? true : isPairs ? pairs.every((p) => sides[p.id]) : top !== null;

  async function submit() {
    if (!complete) {
      setHint(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: exercise.id,
        attendee_id: attendeeId,
        payload: { kind: "predict", text: "(predicted)", ...(isPairs ? { picks: sides } : top ? { pick: top } : {}) },
      });
      onDone();
    } catch {
      setError("Couldn't save — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-5 text-left">
      {!target && <p className="text-white/60">There&apos;s nothing to predict here yet, so carry on.</p>}

      {isPairs &&
        pairs.map((p) => (
          <div key={p.id} className="grid grid-cols-2 gap-2">
            {(["left", "right"] as const).map((side) => (
              <button
                key={side}
                type="button"
                aria-pressed={sides[p.id] === side}
                onClick={() => setSides((prev) => ({ ...prev, [p.id]: side }))}
                className={`rounded-2xl border px-3 py-4 text-base font-medium leading-snug transition ${sides[p.id] === side ? "glass-on" : "glass"}`}
              >
                {side === "left" ? p.left : p.right}
              </button>
            ))}
          </div>
        ))}

      {!isPairs &&
        options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={top === o.id}
            onClick={() => setTop(o.id)}
            className={`rounded-2xl border px-4 py-3 text-left text-[0.95rem] leading-snug transition ${top === o.id ? "glass-on" : "glass"}`}
          >
            {o.label}
          </button>
        ))}

      {hint && !complete && <p className="text-sm text-brand">Make your guess for each one first.</p>}
      {error && <p className="text-sm text-red-300">{error}</p>}

      <NavButtons
        onBack={onBack}
        backHidden={backHidden}
        backDisabled={busy}
        onNext={submit}
        nextDisabled={busy}
        nextReady={complete}
        nextLabel={busy ? "Saving…" : isLast ? "Finish" : "Continue"}
      />
    </div>
  );
}
