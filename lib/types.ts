export type ExerciseType =
  | "values_tension"
  | "word_choice"
  | "keep_cut"
  | "visual_reaction"
  | "perceptual_map"
  | "priority_ranking"
  | "questionnaire";

// Exercise types answered async, before the session, via their own public
// link - excluded from /join/[sessionId]'s live in-room exercise queue.
export function isPreSessionType(type: ExerciseType): boolean {
  return type === "questionnaire";
}

export type SessionStatus = "open" | "closed";
export type RevealState = "hidden" | "revealed";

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

export interface ImageItem {
  id: string;
  url: string;
  // Storage object path (bucket-relative), kept alongside the public url so
  // removal can delete the actual blob without parsing it back out of a URL.
  path: string;
  order: number;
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

export interface QuestionnaireQuestion {
  id: string;
  text: string;
  // Groups questions under a large divider heading on the fill-out page.
  // Sections render in first-seen order; questions with no section sit in
  // an unlabelled leading group.
  section?: string;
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

export interface QuestionnaireConfig {
  questions: QuestionnaireQuestion[];
}

// `text` is always a human-readable summary of the answer, whatever the
// kind - the facilitator results panel renders that and nothing else, so
// typed answers need no changes there. The structured fields below are
// extra, for any later use.
export interface QuestionnaireAnswer {
  questionId: string;
  text: string;
  kind?: QuestionnaireQuestionKind;
  value?: string | number; // choice option / scale number
  note?: string;
  rows?: { id: string; value: number }[]; // kind "scales"
  order?: string[]; // kind "ranking" - item ids, most important first
  fills?: string[][]; // kind "fill" - [sentenceIndex][blankIndex]
  words?: Record<string, string[]>; // kind "wordbank" - groupId -> chosen words
}

// One row per respondent for the whole exercise, same shape as
// perceptual_map/priority_ranking - item_key is ''.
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

export interface Exercise {
  id: string;
  session_id: string;
  type: ExerciseType;
  position: number;
  config: unknown;
  reveal_state: RevealState;
  created_at: string;
}

export interface Attendee {
  id: string;
  session_id: string;
  name: string;
  joined_at: string;
}
