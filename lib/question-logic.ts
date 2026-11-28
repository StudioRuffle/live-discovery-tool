import type { AudioNote, QuestionItemConfig, QuestionItemResponsePayload } from "./types";

// A question's in-progress answer state, keyed by exercise id in the
// caller's answers map. Which fields are used depends on the question
// kind - see serializeAnswer / isComplete. Shared by both attendee-facing
// flows (async and live) since a `type: "question"` item can now be
// delivered either way.
export interface Draft {
  value?: string | number;
  note?: string;
  rows?: Record<string, number>;
  order?: string[];
  fills?: string[][]; // kind "fill" - [sentenceIndex][blankIndex]
  words?: Record<string, string[]>; // kind "wordbank" - groupId -> chosen words
  rivals?: { name: string; threat: string }[]; // kind "rivals" - [slotIndex]
  audio?: AudioNote; // kind "text" - a voice note that's already uploaded (a fresh recording lives in flow state until submit)
}

export function scaleNumbers(q: QuestionItemConfig): number[] {
  const min = q.scaleMin ?? 1;
  const max = q.scaleMax ?? 5;
  return Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
}

// A "fill" question is a `template` string with `___` marking each blank,
// filled in `count` times. Splitting on `___` gives the literal text
// segments; there is one blank between each adjacent pair.
export function fillShape(q: QuestionItemConfig) {
  const parts = (q.template ?? "").split("___");
  return { parts, blanks: Math.max(0, parts.length - 1), count: Math.max(1, q.count ?? 1) };
}

// Width for blank `i` of a fill question: per-blank `blankWidths` wins,
// then the whole-question `blankWidth`, then "sm" (a single word).
export function blankSize(q: QuestionItemConfig, i: number): "sm" | "lg" {
  return q.blankWidths?.[i] ?? q.blankWidth ?? "sm";
}

// `hasAudio` = a voice note exists (freshly recorded or already saved) - for
// a text question that allows audio it stands in for typed text.
export function isQuestionComplete(
  q: QuestionItemConfig,
  d: Draft | undefined,
  hasAudio = false
): boolean {
  switch (q.kind ?? "text") {
    case "choice":
      return typeof d?.value === "string" && d.value.length > 0;
    case "scale":
      return typeof d?.value === "number";
    case "scales":
      return (q.rows ?? []).every((r) => typeof d?.rows?.[r.id] === "number");
    case "ranking":
      return (d?.order?.length ?? 0) === (q.items?.length ?? 0) && (q.items?.length ?? 0) > 0;
    case "fill": {
      const { blanks } = fillShape(q);
      if (blanks === 0) return true;
      // Only the first sentence is required; extra copies are optional.
      for (let b = 0; b < blanks; b++) {
        if (!d?.fills?.[0]?.[b]?.trim()) return false;
      }
      return true;
    }
    case "wordbank": {
      const groups = q.wordGroups ?? [];
      return groups.length > 0 && (d?.words?.[groups[0].id]?.length ?? 0) >= 1;
    }
    case "rivals":
      // Only the first rival's name is needed; the other slots and every
      // "what makes them a threat" line are optional.
      return Boolean(d?.rivals?.[0]?.name?.trim());
    default:
      return (
        (hasAudio && Boolean(q.allowAudio)) || (typeof d?.value === "string" && d.value.trim().length > 0)
      );
  }
}

// A choice option that invites a free-text answer ("Something else",
// "Other", "Other (please specify)"). Picking one opens a box to say what.
export function isOtherOption(opt: string | undefined): boolean {
  return /^\s*(something else|other)\b/i.test(opt ?? "");
}

const WEAK_TEXT_ANSWER_MAX_WORDS = 2;

// Flags a free-text answer as worth nudging for more depth - short enough
// that a facilitator reviewing it later would want the attendee to have
// said more (e.g. "Money" for "What's holding the brand back?"). Only
// applies to kind "text": every other kind is already a bounded input
// (a pick, a number, a rank) where "short" doesn't mean "shallow". Skipped
// entirely when the question is flagged `skipDepthNudge` - some text
// questions genuinely expect a one-word/yes-or-no answer.
export function isWeakTextAnswer(
  q: QuestionItemConfig,
  d: Draft | undefined,
  hasAudio = false
): boolean {
  if ((q.kind ?? "text") !== "text" || q.skipDepthNudge || hasAudio) return false;
  const value = typeof d?.value === "string" ? d.value.trim() : "";
  if (!value) return false;
  return value.split(/\s+/).length <= WEAK_TEXT_ANSWER_MAX_WORDS;
}

export function serializeQuestionAnswer(
  q: QuestionItemConfig,
  d: Draft
): QuestionItemResponsePayload {
  const kind = q.kind ?? "text";
  const base = { kind };

  if (kind === "choice") {
    const value = String(d.value ?? "");
    const note = d.note?.trim() || undefined;
    return { ...base, value, note, text: note ? `${value} — ${note}` : value };
  }
  if (kind === "scale") {
    const value = Number(d.value);
    const note = d.note?.trim() || undefined;
    const max = q.scaleMax ?? 5;
    return { ...base, value, note, text: note ? `${value}/${max} — ${note}` : `${value}/${max}` };
  }
  if (kind === "scales") {
    const rows = (q.rows ?? []).map((r) => ({ id: r.id, value: d.rows?.[r.id] ?? 0 }));
    const text = (q.rows ?? [])
      .map((r) => `${r.label}: ${d.rows?.[r.id] ?? "–"}/5`)
      .join("  ·  ");
    return { ...base, rows, text };
  }
  if (kind === "ranking") {
    const order = d.order ?? (q.items ?? []).map((i) => i.id);
    const labelById = new Map((q.items ?? []).map((i) => [i.id, i.label]));
    const text = order.map((id, i) => `${i + 1}. ${labelById.get(id) ?? id}`).join("  ·  ");
    return { ...base, order, text };
  }
  if (kind === "fill") {
    const { parts, blanks, count } = fillShape(q);
    const fills = d.fills ?? [];
    const sentences: string[] = [];
    for (let r = 0; r < count; r++) {
      const rowFills = fills[r] ?? [];
      const empty = blanks > 0 && rowFills.every((v) => !v?.trim());
      if (r > 0 && empty) continue; // drop unfilled extra copies
      sentences.push(
        parts
          .map((seg, i) => seg + (i < blanks ? (rowFills[i]?.trim() || "___") : ""))
          .join("")
          .trim()
      );
    }
    return { ...base, fills, text: sentences.join("  ·  ") };
  }
  if (kind === "rivals") {
    const rivals = (d.rivals ?? [])
      .map((r) => ({ name: r?.name?.trim() ?? "", threat: r?.threat?.trim() ?? "" }))
      .filter((r) => r.name || r.threat);
    const text = rivals.map((r, i) => `${i + 1}. ${r.name || "(unnamed)"}${r.threat ? `: ${r.threat}` : ""}`).join("  ·  ");
    return { ...base, rivals, text };
  }
  if (kind === "wordbank") {
    const groups = q.wordGroups ?? [];
    const words = d.words ?? {};
    const text = groups
      .map((g) => `${g.label}: ${(words[g.id] ?? []).join(", ") || "—"}`)
      .join("  ·  ");
    return { ...base, words, text };
  }
  const text = String(d.value ?? "").trim();
  if (d.audio && q.allowAudio) {
    return { ...base, text: text || "(voice note)", audio: d.audio };
  }
  return { ...base, text };
}
