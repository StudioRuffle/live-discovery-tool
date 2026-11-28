import { LiveCard, LiveDeckFrame } from "@/components/live/live-people";
import { MomentSlide } from "@/components/live/moment-slide";
import { loadSelectedMoments } from "@/lib/live/moments-server";
import { hiddenFromPresent, isAgreedItem, isFacilitatorOnly, isHoldItem, isMomentsItem, isPresentSettings } from "@/lib/facilitator-only";
import { parseIntroText } from "@/lib/intro-text";
import { PHASES, sortByPhase, getPhase, type Phase } from "@/lib/phases";
import type { Exercise, QuestionItemConfig } from "@/lib/types";
import { AgreedCard } from "./agreed-card";
import { ScorecardCamps } from "@/components/live/scorecard-camps";
import { DeckShell } from "./deck-shell";
import { ExercisePanelSwitch } from "./exercise-panel-switch";
import { KIND_OPTIONS } from "./question-fields";

// One card per item (any of the 13 kinds), grouped by phase then position -
// each card mounts that item's results panel via ExercisePanelSwitch, which
// already dispatches `question`-type items to QuestionResultPanel and every
// other type to its existing, unmodified panel. Post-unification, the
// Answers tab renders this same deck twice (once for async items, once for
// live items) rather than splitting by type the way the old Questionnaire/
// Workshop decks did.
export async function AnswersDeck({ exercises: allExercises, live = false }: { exercises: Exercise[]; live?: boolean }) {
  // In a live deck the facilitator can switch items off for Present (e.g. the role question).
  const hiddenIds = live ? hiddenFromPresent(allExercises) : new Set<string>();
  const exercises = allExercises.filter((e) => !isPresentSettings(e) && !hiddenIds.has(e.id));
  // Hold screens are phone-only: they never show in the deck, but each one releases when the deck reaches the next slide.
  let pendingHolds: string[] = [];
  const holdsBefore: string[][] = [];
  const sorted = sortByPhase(exercises, (a, b) => a.position - b.position);
  // Evidence ("moments") and agreement steps sit in the deck at their own position,
  // so each decision can open with the answers that bear on it. They're facilitator-only.
  const momentsLoaded = new Map<string, Awaited<ReturnType<typeof loadSelectedMoments>>>();
  if (live) {
    await Promise.all(
      sorted.filter(isMomentsItem).map(async (e) => {
        momentsLoaded.set(e.id, await loadSelectedMoments(e.id));
      })
    );
  }
  // Items the room actually answers (for the live results panels' siblings).
  const answerable = sorted.filter((e) => !isFacilitatorOnly(e) && !isHoldItem(e));
  // A hold screen waits for the question just before it: revealing that question's answers releases it.
  const releasesWith = new Map<string, string[]>();
  let lastAnswerable: string | null = null;
  for (const e of sorted) {
    if (isHoldItem(e)) {
      if (lastAnswerable) releasesWith.set(lastAnswerable, [...(releasesWith.get(lastAnswerable) ?? []), e.id]);
    } else {
      lastAnswerable = isFacilitatorOnly(e) ? null : e.id;
    }
  }

  // In a live deck the results are held back until the room has answered and
  // the facilitator reveals them together, with names and the biggest split
  // shown underneath (see components/live/live-people.tsx).
  // An exercise's intro text may be "# Headline" plus guide text; show the headline
  // as the prompt and the guide text beneath it, never the raw "#".
  const promptFor = (exercise: Exercise) => {
    if (exercise.type === "question") return String((exercise.config as QuestionItemConfig).text ?? "");
    const intro = parseIntroText(exercise.intro_text);
    return intro.title ?? (intro.body || exercise.type.replace(/_/g, " "));
  };
  const detailFor = (exercise: Exercise) => (exercise.type === "question" ? undefined : parseIntroText(exercise.intro_text).title ? parseIntroText(exercise.intro_text).body || undefined : undefined);

  const cardClass = "rounded-2xl glass-still p-5 group-data-[present=true]:border-transparent group-data-[present=true]:bg-transparent";
  const cards: React.ReactNode[] = [];
  const labels: string[] = [];
  const phases: (Phase | undefined)[] = [];
  const bare: boolean[] = [];
  let momentSlides = 0;
  let agreedSteps = 0;

  for (const exercise of sorted) {
    if (isHoldItem(exercise)) {
      if (live) pendingHolds.push(exercise.id);
      continue;
    }
    const phase = getPhase(exercise.phase);
    const prefix = phase ? `${phase.label} · ` : "";
    if (isMomentsItem(exercise)) {
      const loaded = momentsLoaded.get(exercise.id);
      (loaded?.moments ?? []).forEach((moment, i, all) => {
        cards.push(
          <div key={`${exercise.id}:${moment.id}`} className={cardClass}>
            <MomentSlide moment={moment} people={loaded?.people ?? []} index={i + 1} total={all.length} recap={loaded?.sourceIsLive} />
          </div>
        );
        labels.push(`${prefix}${loaded?.sourceIsLive ? "Recap" : "Evidence"} · ${i + 1} of ${all.length}`);
        phases.push(phase);
        bare.push(true);
        holdsBefore.push(pendingHolds);
        pendingHolds = [];
        momentSlides++;
      });
      continue;
    }
    if (isAgreedItem(exercise)) {
      if (!live) continue;
      const c = exercise.config as QuestionItemConfig;
      cards.push(
        <div key={exercise.id} className={cardClass}>
          <AgreedCard exerciseId={exercise.id} label={String(c.text ?? "")} initial={c.agreed ?? ""} />
        </div>
      );
      labels.push(`${prefix}Agreed`);
      phases.push(phase);
      bare.push(true);
      holdsBefore.push(pendingHolds);
      pendingHolds = [];
      agreedSteps++;
      continue;
    }
    cards.push(
      <div key={exercise.id} className={cardClass}>
        {live ? (
          <LiveCard exercise={exercise} prompt={promptFor(exercise)} detail={detailFor(exercise)} releases={releasesWith.get(exercise.id)}>
            <ExercisePanelSwitch exercise={exercise} siblings={answerable} />
          </LiveCard>
        ) : (
          <ExercisePanelSwitch exercise={exercise} siblings={answerable} />
        )}
      </div>
    );
    const typeLabel =
      exercise.type === "question"
        ? (KIND_OPTIONS.find((k) => k.value === ((exercise.config as QuestionItemConfig).kind ?? "text"))?.label ?? ((exercise.config as QuestionItemConfig).kind === "personality" ? "Personality profile" : (exercise.config as QuestionItemConfig).kind === "hold" ? "Hold screen" : "Question"))
        : exercise.type.replace(/_/g, " ");
    labels.push(`${prefix}${typeLabel}`);
    phases.push(phase);
    bare.push(false);
    holdsBefore.push(pendingHolds);
    pendingHolds = [];
    // A scorecard gets a second slide after the room's card: everyone's own card, grouped by focus.
    if (live && exercise.type === "point_allocation" && (exercise.config as { display?: string }).display === "scorecard") {
      cards.push(
        <div key={`${exercise.id}:camps`} className={cardClass}>
          <ScorecardCamps exercise={exercise} prompt={promptFor(exercise)} />
        </div>
      );
      labels.push(`${prefix}Scorecards by focus`);
      phases.push(phase);
      bare.push(false);
      holdsBefore.push([]);
    }
  }

  if (cards.length === 0) {
    return <p className="text-white/50">Nothing here yet.</p>;
  }

  const extras = [
    momentSlides > 0 ? `${momentSlides} evidence slide${momentSlides === 1 ? "" : "s"}` : "",
    agreedSteps > 0 ? `${agreedSteps} agreement${agreedSteps === 1 ? "" : "s"}` : "",
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-white/40">
        {PHASES.length} phases · {answerable.length} item{answerable.length === 1 ? "" : "s"}
        {extras.length > 0 ? ` · ${extras.join(" · ")}` : ""}
      </p>
      {live ? (
        <LiveDeckFrame>
          <DeckShell cards={cards} labels={labels} phases={phases} bare={bare} holdsBefore={holdsBefore} holdsAtEnd={pendingHolds} />
        </LiveDeckFrame>
      ) : (
        <DeckShell cards={cards} labels={labels} phases={phases} bare={bare} />
      )}
    </div>
  );
}
