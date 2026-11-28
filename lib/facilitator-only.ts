import type { Exercise } from "@/lib/types";

// Some items exist only for the facilitator and never go to attendees:
// "moments" (evidence from earlier answers), "agreed" (the sentence the room
// settled on) and "present_settings" (which items to leave out of the Present deck).
const FACILITATOR_ONLY_KINDS = ["moments", "present_settings", "agreed"];

export function isFacilitatorOnly(e: Pick<Exercise, "type" | "config">): boolean {
  return e.type === "question" && FACILITATOR_ONLY_KINDS.includes((e.config as { kind?: string } | null)?.kind ?? "");
}

export function isPresentSettings(e: Pick<Exercise, "type" | "config">): boolean {
  return e.type === "question" && (e.config as { kind?: string } | null)?.kind === "present_settings";
}

export function isMomentsItem(e: Pick<Exercise, "type" | "config">): boolean {
  return e.type === "question" && (e.config as { kind?: string } | null)?.kind === "moments";
}

// Ids the facilitator has switched off for Present, read from the discovery's settings item.
export function hiddenFromPresent(items: Exercise[]): Set<string> {
  const settings = items.find(isPresentSettings);
  const hidden = (settings?.config as { hidden?: unknown } | undefined)?.hidden;
  return new Set(Array.isArray(hidden) ? hidden.filter((h): h is string => typeof h === "string") : []);
}

export function isAgreedItem(e: Pick<Exercise, "type" | "config">): boolean {
  return e.type === "question" && (e.config as { kind?: string } | null)?.kind === "agreed";
}

// A hold screen: shown to phones only. It never appears in the Present deck; the room is released from it
// when the deck moves on to the slide after it.
export function isHoldItem(e: Pick<Exercise, "type" | "config">): boolean {
  return e.type === "question" && (e.config as { kind?: string } | null)?.kind === "hold";
}
