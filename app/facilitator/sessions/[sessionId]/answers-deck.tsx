import { PHASES, sortByPhase, getPhase } from "@/lib/phases";
import type { Exercise, QuestionItemConfig } from "@/lib/types";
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
export function AnswersDeck({ exercises }: { exercises: Exercise[] }) {
  const sorted = sortByPhase(exercises, (a, b) => a.position - b.position);

  const cards = sorted.map((exercise) => (
    <div key={exercise.id} className="rounded-2xl border border-white/15 bg-white/[0.03] p-5">
      <ExercisePanelSwitch exercise={exercise} />
    </div>
  ));

  const labels = sorted.map((exercise) => {
    const phase = getPhase(exercise.phase);
    const typeLabel =
      exercise.type === "question"
        ? (KIND_OPTIONS.find((k) => k.value === ((exercise.config as QuestionItemConfig).kind ?? "text"))
            ?.label ?? "Question")
        : exercise.type.replace(/_/g, " ");
    return phase ? `${phase.label} · ${typeLabel}` : typeLabel;
  });

  if (sorted.length === 0) {
    return <p className="text-white/50">Nothing here yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-white/40">
        {PHASES.length} phases · {sorted.length} item{sorted.length === 1 ? "" : "s"}
      </p>
      <DeckShell cards={cards} labels={labels} />
    </div>
  );
}
