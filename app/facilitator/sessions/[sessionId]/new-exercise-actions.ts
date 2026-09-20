"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator, nextExercisePosition, getDiscovery } from "../../actions";
import type {
  AllocationItem,
  Competitor,
  ExerciseType,
  GallerySortBucket,
  PhaseId,
  RatingTrait,
  StageItem,
  Swatch,
} from "@/lib/types";

// Same two helpers as app/facilitator/actions.ts - not exported from there
// (question-item-actions.ts doesn't need intro_text, so they never became
// shared), duplicated here rather than exported solely for this file.
function readPhase(formData: FormData): PhaseId | null {
  const value = String(formData.get("phase") ?? "");
  return value ? (value as PhaseId) : null;
}

function readIntroText(formData: FormData): string | null {
  const value = String(formData.get("intro_text") ?? "").trim();
  return value || null;
}

const GALLERY_SORT_TYPES: ExerciseType[] = ["moodboard_sort", "dos_and_donts"];
const GALLERY_CHOICE_TYPES: ExerciseType[] = ["word_to_image_bridge", "typography_pairing"];

export async function createPointAllocationExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const totalPoints = Math.max(1, Number(formData.get("total_points") ?? 100));
  const labels = (formData.getAll("item_label") as string[]).map((l) => l.trim()).filter(Boolean);
  if (!discoveryId || labels.length < 2) return;

  const items: AllocationItem[] = labels.map((label) => ({ id: crypto.randomUUID(), label }));

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "point_allocation",
    position,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { items, totalPoints },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// No facilitator-authored content beyond the max count and intro copy -
// attendees supply everything else themselves (see AttendeeReferencesConfig).
export async function createAttendeeReferencesExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const maxReferences = Math.max(1, Number(formData.get("max_references") ?? 3));
  if (!discoveryId) return;

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "attendee_references",
    position,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { maxReferences },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// Shared by moodboard_sort and dos_and_donts (see isGallerySortType) - the
// image gallery itself is empty on create, same two-step pattern as
// visual_reaction: this returns the new row's id so ItemAdder can show the
// ImageManager inline right away.
export async function createGallerySortExercise(formData: FormData): Promise<{ id: string }> {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const type = String(formData.get("type") ?? "") as ExerciseType;
  const bucketLabels = (formData.getAll("bucket_label") as string[]).map((l) => l.trim()).filter(Boolean);
  if (!GALLERY_SORT_TYPES.includes(type)) throw new Error("Invalid gallery sort type");
  if (!discoveryId || bucketLabels.length < 2) throw new Error("Missing discovery_id or buckets");

  const buckets: GallerySortBucket[] = bucketLabels.map((label) => ({ id: crypto.randomUUID(), label }));

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { data, error } = await supabase
    .from("exercises")
    .insert({
      session_id: discovery.session_id,
      discovery_id: discoveryId,
      type,
      position,
      phase: readPhase(formData),
      intro_text: readIntroText(formData),
      delivery: discovery.delivery,
      config: { images: [], buckets },
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create exercise");

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
  return { id: data.id as string };
}

export async function createColourReactionExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const hexes = formData.getAll("swatch_hex") as string[];
  const labels = formData.getAll("swatch_label") as string[];

  const swatches: Swatch[] = hexes
    .map((hex, i) => ({ id: crypto.randomUUID(), hex: hex.trim(), label: labels[i]?.trim() || undefined }))
    .filter((s) => /^#[0-9a-fA-F]{3,8}$/.test(s.hex));

  if (!discoveryId || swatches.length < 2) return;

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "colour_reaction",
    position,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { swatches },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// Shared by word_to_image_bridge and typography_pairing (see
// isGalleryChoiceType) - same empty-gallery-then-ImageManager pattern as
// createGallerySortExercise/visual_reaction. `prompt` is only meaningful
// for word_to_image_bridge; typography_pairing's form never sends it.
export async function createGalleryChoiceExercise(formData: FormData): Promise<{ id: string }> {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const type = String(formData.get("type") ?? "") as ExerciseType;
  const prompt = String(formData.get("prompt") ?? "").trim();
  if (!GALLERY_CHOICE_TYPES.includes(type)) throw new Error("Invalid gallery choice type");
  if (!discoveryId) throw new Error("Missing discovery_id");

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { data, error } = await supabase
    .from("exercises")
    .insert({
      session_id: discovery.session_id,
      discovery_id: discoveryId,
      type,
      position,
      phase: readPhase(formData),
      intro_text: readIntroText(formData),
      delivery: discovery.delivery,
      config: { images: [], prompt: prompt || undefined },
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create exercise");

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
  return { id: data.id as string };
}

export async function createJourneyStageReactionExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const labels = (formData.getAll("stage_label") as string[]).map((l) => l.trim()).filter(Boolean);
  if (!discoveryId || labels.length < 2) return;

  const stages: StageItem[] = labels.map((label) => ({ id: crypto.randomUUID(), label }));

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "journey_stage_reaction",
    position,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { stages },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

export async function createCompetitiveRatingMatrixExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const competitorNames = (formData.getAll("competitor_name") as string[]).map((n) => n.trim()).filter(Boolean);
  const traitLabels = (formData.getAll("trait_label") as string[]).map((l) => l.trim()).filter(Boolean);
  if (!discoveryId || competitorNames.length < 2 || traitLabels.length === 0) return;

  const competitors: Competitor[] = competitorNames.map((name) => ({ id: crypto.randomUUID(), name }));
  const traits: RatingTrait[] = traitLabels.map((label) => ({ id: crypto.randomUUID(), label }));

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const position = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "competitive_rating_matrix",
    position,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { competitors, traits },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}
