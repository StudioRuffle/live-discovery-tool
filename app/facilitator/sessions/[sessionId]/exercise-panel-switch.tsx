import {
  isGalleryChoiceType,
  isGallerySortType,
  isPairExerciseType,
  type ColourReactionConfig,
  type CompetitiveRatingMatrixConfig,
  type Exercise,
  type GalleryChoiceConfig,
  type GallerySortConfig,
  type PairExerciseConfig,
  type PerceptualMapConfig,
  type PointAllocationConfig,
  type PriorityRankingConfig,
  type QuestionItemConfig,
  type SacredCowsConfig,
  type StageReactionConfig,
  type VisualReactionConfig,
} from "@/lib/types";
import { ResultsPanel } from "./exercises/[exerciseId]/results-panel";
import { KeepCutPanel } from "./exercises/[exerciseId]/keep-cut-panel";
import { VisualReactionPanel } from "./exercises/[exerciseId]/visual-reaction-panel";
import { PerceptualMapPanel } from "./exercises/[exerciseId]/perceptual-map-panel";
import { PriorityRankingPanel } from "./exercises/[exerciseId]/priority-ranking-panel";
import { QuestionResultPanel } from "./exercises/[exerciseId]/question-result-panel";
import { PointAllocationPanel } from "./exercises/[exerciseId]/point-allocation-panel";
import { AttendeeReferencesPanel } from "./exercises/[exerciseId]/attendee-references-panel";
import { GallerySortPanel } from "./exercises/[exerciseId]/gallery-sort-panel";
import { GalleryChoicePanel } from "./exercises/[exerciseId]/gallery-choice-panel";
import { ColourReactionPanel } from "./exercises/[exerciseId]/colour-reaction-panel";
import { JourneyStagePanel } from "./exercises/[exerciseId]/journey-stage-panel";
import { CompetitiveRatingMatrixPanel } from "./exercises/[exerciseId]/competitive-rating-matrix-panel";
import { SacredCowsPanel } from "./exercises/[exerciseId]/sacred-cows-panel";
import { WallPanel } from "@/components/live/wall-panel";
import { PredictPanel } from "@/components/live/predict-panel";
import { PersonalityPanel } from "@/components/live/personality-panel";

// The type -> results-panel dispatch, extracted from
// exercises/[exerciseId]/page.tsx so both that standalone page and the
// unified Answers deck (answers-deck.tsx) share one branch instead of two
// copies drifting apart. Deliberately excludes `visual_reaction`'s
// ImageManager (setup UI, not a results view) and the legacy
// `questionnaire` type (pre-unification bundled exercise, superseded by
// individual `question` rows) - callers needing those handle them
// separately.
export function ExercisePanelSwitch({ exercise, siblings }: { exercise: Exercise; siblings?: Exercise[] }) {
  if (exercise.type === "question") {
    const kind = (exercise.config as QuestionItemConfig).kind;
    if (kind === "wall") return <WallPanel exerciseId={exercise.id} config={exercise.config as QuestionItemConfig} />;
    if (kind === "personality") return <PersonalityPanel exercise={exercise} />;
    if (kind === "predict") {
      const target = siblings?.find((i) => i.id === (exercise.config as QuestionItemConfig).targetExerciseId);
      return <PredictPanel exercise={exercise} target={target} />;
    }
    return (
      <QuestionResultPanel exerciseId={exercise.id} config={exercise.config as QuestionItemConfig} />
    );
  }
  if (isPairExerciseType(exercise.type)) {
    return (
      <ResultsPanel exerciseId={exercise.id} pairs={(exercise.config as PairExerciseConfig).pairs ?? []} />
    );
  }
  if (exercise.type === "keep_cut") {
    return <KeepCutPanel exerciseId={exercise.id} />;
  }
  if (exercise.type === "visual_reaction") {
    return (
      <VisualReactionPanel
        exerciseId={exercise.id}
        images={(exercise.config as VisualReactionConfig).images ?? []}
      />
    );
  }
  if (exercise.type === "perceptual_map") {
    return (
      <PerceptualMapPanel exerciseId={exercise.id} config={exercise.config as PerceptualMapConfig} />
    );
  }
  if (exercise.type === "priority_ranking") {
    return (
      <PriorityRankingPanel
        exerciseId={exercise.id}
        config={exercise.config as PriorityRankingConfig}
      />
    );
  }
  if (exercise.type === "point_allocation") {
    return (
      <PointAllocationPanel exerciseId={exercise.id} config={exercise.config as PointAllocationConfig} />
    );
  }
  if (exercise.type === "attendee_references") {
    return <AttendeeReferencesPanel exerciseId={exercise.id} />;
  }
  if (isGallerySortType(exercise.type)) {
    const config = exercise.config as GallerySortConfig;
    return <GallerySortPanel exerciseId={exercise.id} images={config.images ?? []} buckets={config.buckets ?? []} />;
  }
  if (isGalleryChoiceType(exercise.type)) {
    return (
      <GalleryChoicePanel
        exerciseId={exercise.id}
        images={(exercise.config as GalleryChoiceConfig).images ?? []}
      />
    );
  }
  if (exercise.type === "colour_reaction") {
    return (
      <ColourReactionPanel
        exerciseId={exercise.id}
        swatches={(exercise.config as ColourReactionConfig).swatches ?? []}
      />
    );
  }
  if (exercise.type === "journey_stage_reaction") {
    return (
      <JourneyStagePanel
        exerciseId={exercise.id}
        stages={(exercise.config as StageReactionConfig).stages ?? []}
        upLabel={(exercise.config as StageReactionConfig).upLabel}
        downLabel={(exercise.config as StageReactionConfig).downLabel}
      />
    );
  }
  if (exercise.type === "competitive_rating_matrix") {
    return (
      <CompetitiveRatingMatrixPanel
        exerciseId={exercise.id}
        config={exercise.config as CompetitiveRatingMatrixConfig}
      />
    );
  }
  if (exercise.type === "sacred_cows") {
    return (
      <SacredCowsPanel exerciseId={exercise.id} items={(exercise.config as SacredCowsConfig).items ?? []} />
    );
  }
  return <p className="text-white/50">Results view for &quot;{exercise.type}&quot; isn&apos;t built yet.</p>;
}
