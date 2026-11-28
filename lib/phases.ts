import type { PhaseId } from "./types";

export interface Phase {
  id: PhaseId;
  order: number; // 1-based, matches "Phase N" copy
  label: string;
  emoji: string; // public/ path
  body: string; // intro paragraph shown on the phase-intro screen
}

// The 4 fixed discovery phases, shared by the pre-session questionnaire and
// the live Workshop. Fixed and structural (not client-configurable data),
// so this lives as a code constant rather than a database table - see
// PhaseId in lib/types.ts and the `phase` field on QuestionnaireQuestion /
// Exercise that tags items into one of these.
export const PHASES: Phase[] = [
  {
    id: "north_star",
    order: 1,
    label: "North Star",
    emoji: "/brand/emoji/rocket_3.png",
    body: "Before we design anything, we need to know what success actually looks like for this event. Everything else points back to that.",
  },
  {
    id: "who_you_are",
    order: 2,
    label: "Who You Are",
    emoji: "/brand/emoji/speech-bubble_3.png",
    body: "This is about the personality of the room, how you want someone to feel the moment they walk in. It's what gives the event a distinct character instead of feeling like any other conference.",
  },
  {
    id: "what_you_believe",
    order: 3,
    label: "What You Believe",
    emoji: "/brand/emoji/heart_3.png",
    body: "Every event worth remembering stands for something specific. These questions find the belief that sets EDGE apart from other channel events.",
  },
  {
    id: "how_you_show_up",
    order: 4,
    label: "How You Show Up",
    emoji: "/brand/emoji/magnifying-glass_3.png",
    body: "This is what it all looks like on the day: the brand visuals. Everything from the earlier sections, brought to life.",
  },
];

export function getPhase(id: PhaseId | null | undefined): Phase | undefined {
  return PHASES.find((p) => p.id === id);
}

// Groups items into the 4 fixed phases, phase order first, then a
// caller-supplied tiebreaker within a phase (e.g. an exercise's authored
// `position`). Items with no phase (pre-migration rows, or not yet
// assigned) sort after every phased item, in their own trailing group.
// Shared by the attendee-facing DiscoveryFlow and the facilitator's
// AnswersDeck, so both agree on ordering.
export function sortByPhase<T extends { phase?: PhaseId | null }>(
  items: T[],
  tiebreak: (a: T, b: T) => number
): T[] {
  const phaseOrder = new Map(PHASES.map((p, i) => [p.id, i]));
  return [...items].sort((a, b) => {
    const pa = a.phase ? (phaseOrder.get(a.phase) ?? PHASES.length) : PHASES.length + 1;
    const pb = b.phase ? (phaseOrder.get(b.phase) ?? PHASES.length) : PHASES.length + 1;
    if (pa !== pb) return pa - pb;
    return tiebreak(a, b);
  });
}

