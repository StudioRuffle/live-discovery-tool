import type {
  CompetitiveRatingMatrixConfig,
  Exercise,
  GallerySortConfig,
  PairExerciseConfig,
  QuestionItemConfig,
  SacredCowsConfig,
  StageReactionConfig,
  VisualReactionConfig,
} from "./types";

// A rough number of "things to actually decide" an exercise asks for, used
// to weight the time estimates on the welcome screen and each phase-intro
// screen so they agree with each other. Several types bundle several quick
// decisions under one exercise - a tap per word pair, a swipe per image, a
// verdict per sacred cow - each far faster than a full typed question, but
// still adding up: counting the whole exercise as a flat "1", the same as
// a single text question, badly undercounts a 6-image reaction screen.
// Weighted at half a question per quick decision. A single continuous
// decision regardless of how many items it touches (a drag-to-rank list, a
// set of point-allocation sliders, one favourite picked from a gallery)
// stays a flat 1, same as a plain question - dragging a list into order
// isn't 5 separate decisions the way 5 image swipes are.
export function exerciseUnits(exercise: Exercise): number {
  const quickDecisions = (n: number) => Math.max(1, n * 0.5);
  switch (exercise.type) {
    case "word_choice":
    case "values_tension":
      return quickDecisions((exercise.config as PairExerciseConfig).pairs?.length ?? 1);
    case "sacred_cows":
      return quickDecisions((exercise.config as SacredCowsConfig).items?.length ?? 1);
    case "visual_reaction":
      return quickDecisions((exercise.config as VisualReactionConfig).images?.length ?? 1);
    case "moodboard_sort":
    case "dos_and_donts":
      return quickDecisions((exercise.config as GallerySortConfig).images?.length ?? 1);
    case "journey_stage_reaction":
      return quickDecisions((exercise.config as StageReactionConfig).stages?.length ?? 1);
    case "competitive_rating_matrix": {
      const config = exercise.config as CompetitiveRatingMatrixConfig;
      return quickDecisions((config.competitors?.length ?? 1) * (config.traits?.length ?? 1));
    }
    case "question": {
      // A "scales" question is the same idea one level down: a quick 1-5
      // tap per row, not one considered answer.
      const config = exercise.config as QuestionItemConfig;
      return config.kind === "scales" ? quickDecisions(config.rows?.length ?? 1) : 1;
    }
    default:
      return 1;
  }
}

// Minutes for a set of exercises, ~65 seconds per unit above, rounded to
// the nearest `roundTo` minutes - deliberately generous so nobody feels
// rushed. `roundTo` is 5 for the welcome screen's single total, 1 for each
// phase-intro's smaller number (rounding a 3-question phase to the nearest
// 5 would read as "0 minutes" or overshoot badly).
export function estimateMinutes(exercises: Exercise[], roundTo: 1 | 5 = 5): number {
  const units = exercises.reduce((sum, e) => sum + exerciseUnits(e), 0);
  const minMinutes = roundTo === 5 ? 5 : 1;
  return Math.max(minMinutes, Math.round((units * 1.1) / roundTo) * roundTo);
}
