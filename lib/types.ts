export type ExerciseType =
  | "values_tension"
  | "word_choice"
  | "keep_cut"
  | "visual_reaction"
  | "perceptual_map"
  | "priority_ranking"
  | "questionnaire" // legacy only - a pre-unification bundled exercise; nothing creates these anymore, see 0008_unify_items.sql
  | "question" // one of the 7 QuestionnaireQuestionKind kinds, as its own row
  // The 9 new types added in 0010_new_exercise_types.sql for the 25-item
  // standard discovery template - see docs/responses-payload-shapes.md.
  | "point_allocation"
  | "attendee_references"
  | "dos_and_donts"
  | "moodboard_sort"
  | "colour_reaction"
  | "word_to_image_bridge"
  | "typography_pairing"
  | "journey_stage_reaction"
  | "competitive_rating_matrix";

// A discovery's delivery mode, fixed at creation - 'async' means answered
// any time via its own personal link, 'live' means answered together in
// the room. See Discovery below - this used to be a per-item concept
// (0008_unify_items.sql) before multiple named discoveries per session
// replaced it (0009_discoveries.sql).
export type Delivery = "async" | "live";

export type SessionStatus = "open" | "closed";
export type RevealState = "hidden" | "revealed";

// The 4 fixed discovery phases shared by the questionnaire and the live
// Workshop - see lib/phases.ts for the PHASES constant (labels, emoji,
// intro copy) and the sortByPhase() helper that groups items by this.
export type PhaseId =
  | "north_star"
  | "who_you_are"
  | "what_you_believe"
  | "how_you_show_up";

// config/payload shapes: see docs/responses-payload-shapes.md

export interface Pair {
  id: string;
  left: string;
  right: string;
}

export interface PairExerciseConfig {
  pairs: Pair[];
}

export interface PairResponsePayload {
  pairId: string;
  choice: "left" | "right";
  note?: string;
}

export interface KeepCutResponsePayload {
  keep: string;
  cut: string;
}

export function isPairExerciseType(type: ExerciseType): boolean {
  return type === "values_tension" || type === "word_choice";
}

// "Sort every image in a gallery into one of a few facilitator-labeled
// buckets" - one mechanic shared by two distinctly-named tools (Moodboard
// Sort's default Yes/No/Maybe, Do's and Don'ts' fixed Never-us/Core-to-us).
export function isGallerySortType(type: ExerciseType): boolean {
  return type === "moodboard_sort" || type === "dos_and_donts";
}

// "Pick your one favourite image from a gallery, optionally prompted by a
// word" - one mechanic shared by Word-to-Image Bridge (prompt set) and
// Typography Pairing (no prompt, just the images).
export function isGalleryChoiceType(type: ExerciseType): boolean {
  return type === "word_to_image_bridge" || type === "typography_pairing";
}

export interface ImageItem {
  id: string;
  url: string;
  // Storage object path (bucket-relative), kept alongside the public url so
  // removal can delete the actual blob without parsing it back out of a URL.
  path: string;
  order: number;
  label?: string; // facilitator-authored caption shown alongside the image
}

export interface VisualReactionConfig {
  images: ImageItem[];
}

export interface VisualReactionResponsePayload {
  imageId: string;
  reaction: "up" | "down";
  note?: string;
}

export interface Competitor {
  id: string;
  name: string;
}

export interface PerceptualMapConfig {
  xAxis: { left: string; right: string };
  yAxis: { bottom: string; top: string };
  competitors: Competitor[];
}

export interface Placement {
  competitorId: string;
  x: number; // 0..1, normalized within xAxis bounds
  y: number; // 0..1, normalized within yAxis bounds
}

export interface PerceptualMapResponsePayload {
  placements: Placement[];
}

export interface RankItem {
  id: string;
  label: string;
}

export interface PriorityRankingConfig {
  items: RankItem[];
}

// order[0] is the attendee's top priority, order[length-1] their last -
// one row per attendee for the whole exercise, same as perceptual_map.
export interface PriorityRankingResponsePayload {
  order: string[];
}

// --- The 9 new exercise types (0010_new_exercise_types.sql) ---

export interface AllocationItem {
  id: string;
  label: string;
}

export interface PointAllocationConfig {
  items: AllocationItem[];
  totalPoints: number; // default 100
}

// One row per attendee for the whole exercise (item_key '') - every
// allocation submitted together, same single-submission pattern as
// perceptual_map/priority_ranking.
export interface PointAllocationResponsePayload {
  allocations: { itemId: string; points: number }[];
}

// Attendees upload their own images here (new Storage bucket
// `attendee-references`, anon-insert policy added in
// 0010_new_exercise_types.sql) - the one exercise type where `payload`
// itself carries Storage paths, so cleanup (deleteExercise/
// deleteDiscoveryAction) must sweep `responses.payload` for this type
// instead of `exercises.config`.
export interface AttendeeReferencesConfig {
  maxReferences: number; // default 3
}

export interface AttendeeReference {
  url: string;
  path: string; // bucket-relative Storage path, same url/path split as ImageItem
  why: string;
}

export interface AttendeeReferencesResponsePayload {
  references: AttendeeReference[];
}

export interface GallerySortBucket {
  id: string;
  label: string;
}

// Shared by moodboard_sort and dos_and_donts - see isGallerySortType().
export interface GallerySortConfig {
  images: ImageItem[];
  buckets: GallerySortBucket[];
}

// One row per attendee per image (item_key from `imageId`, same convention
// as visual_reaction) - which bucket that image was sorted into.
export interface GallerySortResponsePayload {
  imageId: string;
  bucketId: string;
}

export interface Swatch {
  id: string;
  hex: string;
  label?: string;
}

export interface ColourReactionConfig {
  swatches: Swatch[];
}

// One row per attendee for the whole exercise (item_key '') - every
// selection submitted together.
export interface ColourReactionResponsePayload {
  right: string[]; // swatch ids that feel right for the brand
  wrong: string[]; // swatch ids that feel wrong
}

// Shared by word_to_image_bridge and typography_pairing - see
// isGalleryChoiceType(). `prompt` is the bridge word for
// word_to_image_bridge; typography_pairing leaves it unset.
export interface GalleryChoiceConfig {
  images: ImageItem[];
  prompt?: string;
}

// One row per attendee for the whole exercise (item_key '') - a single
// favourite pick, not a per-image reaction.
export interface GalleryChoiceResponsePayload {
  imageId: string;
  note?: string;
}

export interface StageItem {
  id: string;
  label: string;
}

// Same up/down+note mechanic as visual_reaction, over text-only stage
// cards instead of images - no gallery needed.
export interface StageReactionConfig {
  stages: StageItem[];
}

// One row per attendee per stage. Uses the generic `itemId` key (not
// `imageId`) since a stage isn't an image - responses.item_key's generated
// column was broadened in 0010_new_exercise_types.sql to also coalesce
// this key.
export interface StageReactionResponsePayload {
  itemId: string;
  reaction: "up" | "down";
  note?: string;
}

export interface RatingTrait {
  id: string;
  label: string;
}

// "Us" plus 2-3 named competitors (reuses Competitor) rated across a set
// of facilitator-defined traits.
export interface CompetitiveRatingMatrixConfig {
  competitors: Competitor[];
  traits: RatingTrait[];
}

// One row per attendee for the whole exercise (item_key '') - every
// competitor x trait rating submitted together.
export interface CompetitiveRatingMatrixResponsePayload {
  ratings: { competitorId: string; traitId: string; value: number }[];
}

// A question renders as a plain textarea unless `kind` says otherwise.
// Every field below `text` is optional so pre-typed configs (`{id,text}`
// only, e.g. supabase/seed.sql) keep parsing and rendering exactly as
// before - they're just untyped `kind: "text"` questions with no section.
export type QuestionnaireQuestionKind =
  | "text"
  | "choice" // single-select from `options`, rendered as big tappable buttons
  | "scale" // one 1-5 (or scaleMin..scaleMax) selector
  | "scales" // a labelled grid of 1-5 selectors, one per `rows` entry
  | "ranking" // reorder `items` most-important-first
  | "fill" // fill-in-the-blank: `template` sentence with `___` blanks, repeated `count` times
  | "wordbank"; // tap-to-pick word chips into one or more capped groups

export interface QuestionnaireScaleRow {
  id: string;
  label: string;
  minLabel?: string;
  maxLabel?: string;
}

export interface QuestionnaireRankItem {
  id: string;
  label: string;
}

export interface QuestionnaireWordGroup {
  id: string;
  label: string;
  max: number; // most chips this group accepts
}

// The `config` shape for a `type: "question"` exercise - one of the 7
// QuestionnaireQuestionKind kinds. `id` and `phase` deliberately aren't
// here: since unification (0008_unify_items.sql), each question is its own
// exercise row, so its id and phase are the exercise's own `id`/`phase`
// columns, not part of config.
export interface QuestionItemConfig {
  text: string;
  help?: string; // small helper line under the question
  kind?: QuestionnaireQuestionKind; // default "text"
  options?: string[]; // kind "choice"
  allowNote?: boolean; // kind "choice" | "scale" - adds an optional "why" field
  scaleMin?: number; // kind "scale" - default 1
  scaleMax?: number; // kind "scale" - default 5
  minLabel?: string; // kind "scale"
  maxLabel?: string; // kind "scale"
  rows?: QuestionnaireScaleRow[]; // kind "scales"
  items?: QuestionnaireRankItem[]; // kind "ranking"
  template?: string; // kind "fill" - sentence with `___` marking each blank
  count?: number; // kind "fill" - how many copies of the sentence to fill in (default 1)
  blankWidth?: "sm" | "lg"; // kind "fill" - "lg" = a phrase-width blank (default "sm", a word)
  blankWidths?: ("sm" | "lg")[]; // kind "fill" - per-blank width; overrides blankWidth
  wordOptions?: string[]; // kind "wordbank" - suggested chips (shared by all groups)
  wordGroups?: QuestionnaireWordGroup[]; // kind "wordbank"
  allowCustom?: boolean; // kind "wordbank" - allow typing a word not in the bank
}

// Legacy shape only - pre-unification bundled `type: "questionnaire"`
// exercises held every question inline in one array. Nothing creates these
// anymore; kept only in case any unmigrated row is ever encountered.
export interface QuestionnaireQuestion extends QuestionItemConfig {
  id: string;
  section?: string;
  phase?: PhaseId;
}

export interface QuestionnaireConfig {
  questions: QuestionnaireQuestion[];
}

// `text` is always a human-readable summary of the answer, whatever the
// kind - the facilitator results panel renders that and nothing else, so
// typed answers need no changes there. The structured fields below are
// extra, for any later use. Also IS the response `payload` shape for a
// `type: "question"` exercise (post-unification) - one row per attendee
// per question, same single-submission pattern as keep_cut/perceptual_map
// (item_key ''), just without the legacy `questionId` wrapper key since
// the exercise id already says which question this is.
export interface QuestionItemResponsePayload {
  text: string;
  kind?: QuestionnaireQuestionKind;
  value?: string | number; // choice option / scale number
  note?: string;
  rows?: { id: string; value: number }[]; // kind "scales"
  order?: string[]; // kind "ranking" - item ids, most important first
  fills?: string[][]; // kind "fill" - [sentenceIndex][blankIndex]
  words?: Record<string, string[]>; // kind "wordbank" - groupId -> chosen words
}

// Legacy shape only - see QuestionnaireQuestion.
export interface QuestionnaireAnswer extends QuestionItemResponsePayload {
  questionId: string;
}

// Legacy shape only - one row per respondent for the whole (pre-unification
// bundled) questionnaire exercise.
export interface QuestionnaireResponsePayload {
  answers: QuestionnaireAnswer[];
}

export interface Client {
  id: string;
  name: string;
  created_at: string;
}

export interface Session {
  id: string;
  client_id: string;
  name: string;
  status: SessionStatus;
  created_at: string;
}

// One named, self-contained discovery within a session - e.g. "Discovery 1"
// sent out async to marketing leads, "Discovery 2" run live in a workshop
// with a different group. `delivery` is fixed at creation (like a
// question's `kind`, changing it means delete-and-recreate) and every item
// under it (see Exercise.discovery_id) inherits it - there is no per-item
// delivery anymore, see 0009_discoveries.sql.
export interface Discovery {
  id: string;
  session_id: string;
  name: string;
  delivery: Delivery;
  position: number;
  created_at: string;
}

export interface Exercise {
  id: string;
  session_id: string;
  // Which discovery this item belongs to - determines its delivery mode
  // and which shareable link serves it. Always set for any item created
  // since 0009_discoveries.sql; pre-migration rows are backfilled by
  // scripts/migrate-to-discoveries.mjs.
  discovery_id: string;
  type: ExerciseType;
  position: number;
  config: unknown;
  reveal_state: RevealState;
  // Which of the 4 fixed discovery phases this item belongs to - null on
  // pre-migration rows ("Unassigned" in the facilitator UI until
  // reassigned).
  phase: PhaseId | null;
  // Optional framing/guide copy shown to attendees above the interactive
  // part of an exercise-type item - the exercise-type equivalent of a
  // `question`-type item's own `config.help` field (questions keep their
  // help text inline in config rather than using this column).
  intro_text: string | null;
  created_at: string;
}

export interface Attendee {
  id: string;
  session_id: string;
  name: string;
  joined_at: string;
}
