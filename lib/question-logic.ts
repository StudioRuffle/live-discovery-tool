import type { QuestionItemConfig, QuestionItemResponsePayload } from "./types";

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

export function isQuestionComplete(q: QuestionItemConfig, d: Draft | undefined): boolean {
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
    default:
      return typeof d?.value === "string" && d.value.trim().length > 0;
  }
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
  if (kind === "wordbank") {
    const groups = q.wordGroups ?? [];
    const words = d.words ?? {};
    const text = groups
      .map((g) => `${g.label}: ${(words[g.id] ?? []).join(", ") || "—"}`)
      .join("  ·  ");
    return { ...base, words, text };
  }
  return { ...base, text: String(d.value ?? "").trim() };
}
