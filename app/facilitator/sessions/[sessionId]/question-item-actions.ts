"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator, nextExercisePosition, getDiscovery } from "../../actions";
import type {
  PhaseId,
  QuestionItemConfig,
  QuestionnaireQuestionKind,
  QuestionnaireRankItem,
  QuestionnaireScaleRow,
  QuestionnaireWordGroup,
} from "@/lib/types";

// Splits a textarea's lines into trimmed, non-empty strings - the shared
// input pattern for every repeatable-list field below (options, ranking
// items, wordbank groups/bank), chosen over per-row add/remove buttons to
// keep this form's already-large surface area manageable.
function lines(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

// Reads every kind-specific field for `kind` out of `formData` and returns
// just the QuestionItemConfig fields that kind uses - shared by
// createQuestionItem and updateQuestionItem so the two can't drift.
function readKindFields(
  kind: QuestionnaireQuestionKind,
  formData: FormData
): Partial<QuestionItemConfig> {
  switch (kind) {
    case "text":
      return {
        allowAudio: formData.get("allow_audio") === "on",
        skipDepthNudge: formData.get("skip_depth_nudge") === "on",
        allowSkip: formData.get("allow_skip") === "on",
        referenceExerciseId: String(formData.get("reference_exercise_id") ?? "").trim() || undefined,
      };
    case "choice":
      return {
        options: lines(formData.get("options")),
        allowNote: formData.get("allow_note") === "on",
      };
    case "scale":
      return {
        scaleMin: Number(formData.get("scale_min") ?? 1),
        scaleMax: Number(formData.get("scale_max") ?? 5),
        minLabel: String(formData.get("min_label") ?? "").trim() || undefined,
        maxLabel: String(formData.get("max_label") ?? "").trim() || undefined,
        allowNote: formData.get("allow_note") === "on",
      };
    case "scales": {
      const rows: QuestionnaireScaleRow[] = lines(formData.get("rows")).map((label) => ({
        id: crypto.randomUUID(),
        label,
      }));
      return { rows };
    }
    case "ranking": {
      const items: QuestionnaireRankItem[] = lines(formData.get("items")).map((label) => ({
        id: crypto.randomUUID(),
        label,
      }));
      return { items };
    }
    case "fill":
      return {
        template: String(formData.get("template") ?? "").trim(),
        count: Math.max(1, Number(formData.get("count") ?? 1)),
        blankWidth: formData.get("blank_width") === "lg" ? "lg" : "sm",
      };
    case "wordbank": {
      const wordOptions = lines(formData.get("word_options"));
      // Each line is "Label | max", e.g. "Sounds like | 5".
      const wordGroups: QuestionnaireWordGroup[] = lines(formData.get("groups")).map((line) => {
        const [label, maxStr] = line.split("|").map((s) => s.trim());
        return { id: crypto.randomUUID(), label: label || line, max: Math.max(1, Number(maxStr) || 3) };
      });
      return {
        wordOptions,
        wordGroups,
        allowCustom: formData.get("allow_custom") === "on",
      };
    }
    case "wall":
      return {
        maxIdeas: Math.min(5, Math.max(1, Number(formData.get("max_ideas") ?? 3))),
        votesEach: Math.min(10, Math.max(1, Number(formData.get("votes_each") ?? 3))),
        ranked: formData.get("ranked") === "on",
        blanks: String(formData.get("blanks") ?? "").split("\n").map((b) => b.trim()).filter(Boolean).slice(0, 4),
        // A new wall starts on the writing stage; editing keeps whichever stage it is on.
        stage: "write",
      };
    case "predict":
      return { targetExerciseId: String(formData.get("target_exercise_id") ?? "").trim() || undefined };
    default:
      return {};
  }
}

// Creates a `type: "question"` exercise - one of the 7 question kinds, as
// its own row (post-unification; previously an entry in one shared
// `questionnaire` exercise's `config.questions[]` array). Delivery is
// inherited from the parent discovery, not chosen here - see
// 0009_discoveries.sql.
export async function createQuestionItem(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const phase = String(formData.get("phase") ?? "") as PhaseId;
  const kind = String(formData.get("kind") ?? "text") as QuestionnaireQuestionKind;
  const text = String(formData.get("text") ?? "").trim();
  const help = String(formData.get("help") ?? "").trim();
  const example = String(formData.get("example") ?? "").trim();
  if (!discoveryId || !phase || !text) return;

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const config: QuestionItemConfig = {
    text,
    kind,
    help: help || undefined,
    example: example || undefined,
    ...readKindFields(kind, formData),
  };

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "question",
    position,
    phase,
    delivery: discovery.delivery,
    config,
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// Edits a question in place - kind is fixed at creation (changing it is a
// delete + re-add, since it would mean reconciling fields that belong to a
// different kind than what's stored); phase ordering is handled by the
// generic reorderExercise action instead of this one.
export async function updateQuestionItem(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const text = String(formData.get("text") ?? "").trim();
  const help = String(formData.get("help") ?? "").trim();
  const example = String(formData.get("example") ?? "").trim();
  if (!sessionId || !exerciseId || !text) return;

  const supabase = createAdminClient();
  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Question not found");

  const existing = exercise.config as QuestionItemConfig;
  const kind = existing.kind ?? "text";

  const config: QuestionItemConfig = {
    ...existing,
    text,
    help: help || undefined,
    example: example || undefined,
    ...readKindFields(kind, formData),
    ...(kind === "wall" ? { stage: existing.stage ?? "write" } : {}),
  };

  const { error } = await supabase.from("exercises").update({ config }).eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}
