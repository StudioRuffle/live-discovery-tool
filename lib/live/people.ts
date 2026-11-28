// Shared by the live "who said what" views: who is in the room, a colour for
// each person, and how many answers count as "done" for an exercise.

import {
  isGallerySortType,
  type Exercise,
  type PairExerciseConfig,
  type SacredCowsConfig,
  type StageReactionConfig,
  type VisualReactionConfig,
} from "@/lib/types";

export const PALETTE = ["#ff2252", "#f5b700", "#3ddc97", "#4da3ff", "#b388ff", "#ff8a3d", "#2ec4b6", "#f06292"];

export interface Person {
  id: string;
  name: string;
  color: string;
  initial: string;
}

export interface PeopleRow {
  attendeeId: string;
  payload: Record<string, unknown>;
}

export interface PeopleData {
  revealState: "hidden" | "revealed";
  people: Person[];
  rows: PeopleRow[];
}

export function initialOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

export function toPerson(a: { id: string; name: string }, index: number): Person {
  return { id: a.id, name: a.name, color: PALETTE[index % PALETTE.length], initial: initialOf(a.name) };
}

// How many answer rows one person has to give before they count as having
// finished this exercise (per-item exercises save one row per item).
export function expectedRows(exercise: Pick<Exercise, "type" | "config">): number {
  const c = exercise.config as unknown;
  if (exercise.type === "values_tension" || exercise.type === "word_choice") return Math.max(1, (c as PairExerciseConfig).pairs?.length ?? 1);
  if (exercise.type === "visual_reaction" || isGallerySortType(exercise.type)) return Math.max(1, (c as VisualReactionConfig).images?.length ?? 1);
  if (exercise.type === "journey_stage_reaction") return Math.max(1, (c as StageReactionConfig).stages?.length ?? 1);
  if (exercise.type === "sacred_cows") return Math.max(1, (c as SacredCowsConfig).items?.length ?? 1);
  return 1;
}

export function whoHasAnswered(exercise: Pick<Exercise, "type" | "config">, rows: PeopleRow[]): Set<string> {
  const need = expectedRows(exercise);
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.attendeeId, (counts.get(r.attendeeId) ?? 0) + 1);
  return new Set([...counts.entries()].filter(([, n]) => n >= need).map(([id]) => id));
}
