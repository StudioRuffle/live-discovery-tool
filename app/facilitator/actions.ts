"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AttendeeReferencesResponsePayload,
  Competitor,
  Delivery,
  ExerciseType,
  ImageItem,
  Pair,
  PhaseId,
  RankItem,
  VisualReactionConfig,
} from "@/lib/types";

function readPhase(formData: FormData): PhaseId | null {
  const value = String(formData.get("phase") ?? "");
  return value ? (value as PhaseId) : null;
}

function readIntroText(formData: FormData): string | null {
  const value = String(formData.get("intro_text") ?? "").trim();
  return value || null;
}

const VISUAL_REACTION_BUCKET = "visual-reaction";
const ATTENDEE_REFERENCES_BUCKET = "attendee-references";

const PAIR_EXERCISE_TYPES: ExerciseType[] = ["values_tension", "word_choice"];

// Every exercise type whose config holds a `visual-reaction`-bucket
// ImageItem[] gallery (under `config.images`) - visual_reaction itself
// plus the 4 new gallery-based types (moodboard_sort/dos_and_donts via
// GallerySortConfig, word_to_image_bridge/typography_pairing via
// GalleryChoiceConfig - all three shapes agree on `images: ImageItem[]`).
// Shared by deleteExercise/deleteDiscoveryAction's Storage cleanup sweep.
const GALLERY_EXERCISE_TYPES: ExerciseType[] = [
  "visual_reaction",
  "moodboard_sort",
  "dos_and_donts",
  "word_to_image_bridge",
  "typography_pairing",
];

// Every create*Exercise action needs its parent discovery's session_id
// (for revalidatePath) and delivery (denormalized onto exercises.delivery,
// which stays `not null` in the schema even though nothing reads it at the
// app layer anymore - see 0009_discoveries.sql) - shared here so the six
// create actions below can't drift on how they look it up.
export async function getDiscovery(
  supabase: SupabaseClient,
  discoveryId: string
): Promise<{ session_id: string; delivery: Delivery }> {
  const { data, error } = await supabase
    .from("discoveries")
    .select("session_id, delivery")
    .eq("id", discoveryId)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Discovery not found");
  return data;
}

// Server Actions are POST endpoints Next.js routes to the page that
// defined them - proxy.ts's matcher covers that for pages under
// /facilitator, but Next's own docs warn a matcher change or refactor can
// silently drop that coverage, so every mutating action here checks the
// PIN-gated cookie itself rather than relying on proxy.ts alone.
export async function requireFacilitator() {
  if (!(await isFacilitatorAuthed())) {
    throw new Error("Not authenticated");
  }
}

// Scoped to one discovery, not the whole session - position only ever
// needs to be comparable within a discovery's own phase-organized list,
// never across two discoveries that happen to share a phase name.
export async function nextExercisePosition(
  supabase: SupabaseClient,
  discoveryId: string
): Promise<number> {
  const { data, error } = await supabase
    .from("exercises")
    .select("position")
    .eq("discovery_id", discoveryId)
    .order("position", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.position ?? -1) + 1;
}

async function nextDiscoveryPosition(supabase: SupabaseClient, sessionId: string): Promise<number> {
  const { data, error } = await supabase
    .from("discoveries")
    .select("position")
    .eq("session_id", sessionId)
    .order("position", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.position ?? -1) + 1;
}

// Named createClientRecord, not createClient, to avoid colliding with the
// Supabase client factories of the same name imported elsewhere in the app.
export async function createClientRecord(formData: FormData) {
  await requireFacilitator();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const supabase = createAdminClient();
  const { error } = await supabase.from("clients").insert({ name });
  if (error) throw new Error(error.message);

  revalidatePath("/facilitator");
}

export async function createSession(formData: FormData) {
  await requireFacilitator();
  const clientId = String(formData.get("client_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!clientId || !name) return;

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("sessions")
    .insert({ client_id: clientId, name });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/clients/${clientId}`);
}

export async function closeSession(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  if (!sessionId) return;

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("sessions")
    .update({ status: "closed" })
    .eq("id", sessionId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Shared by every forced-choice-pair exercise type (values_tension,
// word_choice, ...) - only the type and the copy around the form differ,
// see PairExerciseForm.
export async function createPairExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const type = String(formData.get("type") ?? "") as ExerciseType;
  const lefts = formData.getAll("pair_left") as string[];
  const rights = formData.getAll("pair_right") as string[];

  if (!PAIR_EXERCISE_TYPES.includes(type)) return;

  const pairs: Pair[] = lefts
    .map((left, i) => ({
      id: crypto.randomUUID(),
      left: left.trim(),
      right: (rights[i] ?? "").trim(),
    }))
    .filter((p) => p.left && p.right);

  if (!discoveryId || pairs.length === 0) return;

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const nextPosition = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type,
    position: nextPosition,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { pairs },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

export async function createKeepCutExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  if (!discoveryId) return;

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const nextPosition = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "keep_cut",
    position: nextPosition,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: {},
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// Flips a keep_cut exercise to revealed. One-way: there is no un-reveal.
export async function revealExercise(exerciseId: string) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("exercises")
    .update({ reveal_state: "revealed" })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);
}

// Returns the new row's id (unlike the other create*Exercise actions) so
// the unified builder can immediately show the image manager inline for
// this exercise, right where it was added, instead of sending the
// facilitator to a separate results page to upload images afterward.
export async function createVisualReactionExercise(formData: FormData): Promise<{ id: string }> {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  if (!discoveryId) throw new Error("Missing discovery_id");

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const nextPosition = await nextExercisePosition(supabase, discoveryId);

  const { data, error } = await supabase
    .from("exercises")
    .insert({
      session_id: discovery.session_id,
      discovery_id: discoveryId,
      type: "visual_reaction",
      position: nextPosition,
      phase: readPhase(formData),
      intro_text: readIntroText(formData),
      delivery: discovery.delivery,
      config: { images: [] },
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create exercise");

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
  return { id: data.id as string };
}

// Sets or clears one image's facilitator-authored caption, shown alongside
// it in the live Workshop/questionnaire and in the results panel.
export async function updateImageLabel(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const imageId = String(formData.get("image_id") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  if (!exerciseId || !imageId) return;

  const supabase = createAdminClient();

  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const images = (exercise.config as VisualReactionConfig).images ?? [];
  const next = images.map((img) => (img.id === imageId ? { ...img, label: label || undefined } : img));

  const { error: updateError } = await supabase
    .from("exercises")
    .update({ config: { images: next } })
    .eq("id", exerciseId);
  if (updateError) throw new Error(updateError.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}/exercises/${exerciseId}`);
  revalidatePath(`/facilitator/sessions/${exercise.session_id}`);
}

export async function createPerceptualMapExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const xLeft = String(formData.get("x_left") ?? "").trim();
  const xRight = String(formData.get("x_right") ?? "").trim();
  const yBottom = String(formData.get("y_bottom") ?? "").trim();
  const yTop = String(formData.get("y_top") ?? "").trim();
  const names = (formData.getAll("competitor_name") as string[])
    .map((n) => n.trim())
    .filter(Boolean);

  if (!discoveryId || !xLeft || !xRight || !yBottom || !yTop || names.length === 0) return;

  const competitors: Competitor[] = names.map((name) => ({
    id: crypto.randomUUID(),
    name,
  }));

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const nextPosition = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "perceptual_map",
    position: nextPosition,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: {
      xAxis: { left: xLeft, right: xRight },
      yAxis: { bottom: yBottom, top: yTop },
      competitors,
    },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

export async function createPriorityRankingExercise(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const labels = (formData.getAll("item_label") as string[])
    .map((l) => l.trim())
    .filter(Boolean);

  if (!discoveryId || labels.length < 2) return;

  const items: RankItem[] = labels.map((label) => ({
    id: crypto.randomUUID(),
    label,
  }));

  const supabase = createAdminClient();
  const discovery = await getDiscovery(supabase, discoveryId);
  const nextPosition = await nextExercisePosition(supabase, discoveryId);

  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "priority_ranking",
    position: nextPosition,
    phase: readPhase(formData),
    intro_text: readIntroText(formData),
    delivery: discovery.delivery,
    config: { items },
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// Resizing/compression happens client-side (see image-manager.tsx) before
// the file ever reaches this action - keeps this server free of an image
// library, which would add real weight to a serverless function bundle.
export async function uploadImages(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const files = formData.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (!exerciseId || files.length === 0) return;

  const supabase = createAdminClient();

  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const existingImages = ((exercise.config as VisualReactionConfig).images ?? []);
  let nextOrder = existingImages.reduce((max, img) => Math.max(max, img.order), -1) + 1;

  const newImages: ImageItem[] = [];
  for (const file of files) {
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${exerciseId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(VISUAL_REACTION_BUCKET)
      .upload(path, file, { contentType: file.type });
    if (uploadError) throw new Error(uploadError.message);

    const { data: publicUrlData } = supabase.storage
      .from(VISUAL_REACTION_BUCKET)
      .getPublicUrl(path);

    newImages.push({ id: crypto.randomUUID(), url: publicUrlData.publicUrl, path, order: nextOrder++ });
  }

  const { error: updateError } = await supabase
    .from("exercises")
    .update({ config: { images: [...existingImages, ...newImages] } })
    .eq("id", exerciseId);
  if (updateError) throw new Error(updateError.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}/exercises/${exerciseId}`);
}

export async function removeImage(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const imageId = String(formData.get("image_id") ?? "");
  if (!exerciseId || !imageId) return;

  const supabase = createAdminClient();

  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const images = (exercise.config as VisualReactionConfig).images ?? [];
  const target = images.find((img) => img.id === imageId);
  if (!target) return;

  const { error: removeError } = await supabase.storage
    .from(VISUAL_REACTION_BUCKET)
    .remove([target.path]);
  if (removeError) throw new Error(removeError.message);

  const remaining = images.filter((img) => img.id !== imageId);
  const { error: updateError } = await supabase
    .from("exercises")
    .update({ config: { images: remaining } })
    .eq("id", exerciseId);
  if (updateError) throw new Error(updateError.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}/exercises/${exerciseId}`);
}

// direction: -1 moves the image earlier, +1 moves it later (swaps `order`
// with its neighbor in that direction).
export async function reorderImage(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const imageId = String(formData.get("image_id") ?? "");
  const direction = Number(formData.get("direction") ?? 0);
  if (!exerciseId || !imageId || (direction !== -1 && direction !== 1)) return;

  const supabase = createAdminClient();

  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const images = [...((exercise.config as VisualReactionConfig).images ?? [])].sort(
    (a, b) => a.order - b.order
  );
  const index = images.findIndex((img) => img.id === imageId);
  const swapWith = index + direction;
  if (index === -1 || swapWith < 0 || swapWith >= images.length) return;

  const tmp = images[index].order;
  images[index].order = images[swapWith].order;
  images[swapWith].order = tmp;

  const { error: updateError } = await supabase
    .from("exercises")
    .update({ config: { images } })
    .eq("id", exerciseId);
  if (updateError) throw new Error(updateError.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}/exercises/${exerciseId}`);
}

export async function resetSessionResponses(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  if (!sessionId) return;

  const supabase = createAdminClient();
  const { error } = await supabase.rpc("reset_session_responses", {
    p_session_id: sessionId,
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Deletes an exercise outright (not just its responses - the exercise
// setup itself). Responses cascade via the DB foreign key; for any
// gallery-based type we also remove its Storage images first so nothing
// gets orphaned in the bucket the way a plain DB cascade would leave
// behind. attendee_references is the one type whose images live in
// *responses* (attendee-uploaded, not facilitator config) - handled
// separately below.
export async function deleteExercise(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const sessionId = String(formData.get("session_id") ?? "");
  if (!exerciseId || !sessionId) return;

  const supabase = createAdminClient();

  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("type, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) return;

  if (GALLERY_EXERCISE_TYPES.includes(exercise.type)) {
    const images = (exercise.config as VisualReactionConfig).images ?? [];
    if (images.length > 0) {
      const { error: removeError } = await supabase.storage
        .from(VISUAL_REACTION_BUCKET)
        .remove(images.map((img) => img.path));
      if (removeError) throw new Error(removeError.message);
    }
  }

  if (exercise.type === "attendee_references") {
    const paths = await attendeeReferencePaths(supabase, [exerciseId]);
    if (paths.length > 0) {
      const { error: removeError } = await supabase.storage
        .from(ATTENDEE_REFERENCES_BUCKET)
        .remove(paths);
      if (removeError) throw new Error(removeError.message);
    }
  }

  const { error } = await supabase.from("exercises").delete().eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Collects every Storage path an attendee has uploaded under the given
// attendee_references exercises, by reading their submitted responses -
// unlike every other gallery type, these images never touch
// `exercises.config` (facilitator-authored), only `responses.payload`
// (attendee-authored), so cleanup has to source paths from there instead.
async function attendeeReferencePaths(
  supabase: SupabaseClient,
  exerciseIds: string[]
): Promise<string[]> {
  if (exerciseIds.length === 0) return [];
  const { data, error } = await supabase
    .from("responses")
    .select("payload")
    .in("exercise_id", exerciseIds);
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap(
    (row) => (row.payload as AttendeeReferencesResponsePayload).references?.map((r) => r.path) ?? []
  );
}

// Generic neighbor-swap reorder, by `position`, for any item type - the
// unified builder's one ▲▼ control for every kind (question or exercise)
// in a phase. Scoped to one discovery (not the whole session) so two
// discoveries that happen to share a phase name never have their items
// reordered against each other; refuses to swap across a phase boundary
// within that discovery too, same guard as the old per-question reorder.
export async function reorderExercise(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const direction = Number(formData.get("direction") ?? 0);
  if (!sessionId || !discoveryId || !exerciseId || (direction !== -1 && direction !== 1)) return;

  const supabase = createAdminClient();

  const { data: items, error: fetchError } = await supabase
    .from("exercises")
    .select("id, phase, position")
    .eq("discovery_id", discoveryId)
    .order("position", { ascending: true });
  if (fetchError) throw new Error(fetchError.message);

  const phaseItems = (items ?? []).filter((i) => i.phase === (items ?? []).find((x) => x.id === exerciseId)?.phase);
  const index = phaseItems.findIndex((i) => i.id === exerciseId);
  const swapWith = index + direction;
  if (index === -1 || swapWith < 0 || swapWith >= phaseItems.length) return;

  const a = phaseItems[index];
  const b = phaseItems[swapWith];

  const { error: error1 } = await supabase.from("exercises").update({ position: b.position }).eq("id", a.id);
  const { error: error2 } = await supabase.from("exercises").update({ position: a.position }).eq("id", b.id);
  if (error1) throw new Error(error1.message);
  if (error2) throw new Error(error2.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Creates a new named discovery in a session - a self-contained,
// phase-organized item list fixed to one delivery mode (async or live) at
// creation. Replaces the old per-item delivery toggle: a session can now
// hold several discoveries for different groups/moments instead of one
// fixed async bucket and one fixed live bucket.
export async function createDiscovery(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const delivery: Delivery = formData.get("delivery") === "async" ? "async" : "live";
  if (!sessionId || !name) return;

  const supabase = createAdminClient();
  const position = await nextDiscoveryPosition(supabase, sessionId);

  const { error } = await supabase.from("discoveries").insert({
    session_id: sessionId,
    name,
    delivery,
    position,
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

export async function renameDiscovery(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!sessionId || !discoveryId || !name) return;

  const supabase = createAdminClient();
  const { error } = await supabase.from("discoveries").update({ name }).eq("id", discoveryId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Deletes a discovery outright, taking every item under it (and their
// responses) with it via the `exercises.discovery_id` cascade - Storage
// images for any visual_reaction items are removed first, same cleanup
// deleteExercise already does per-exercise, so cascading the DB rows never
// leaves orphaned blobs in the bucket behind.
export async function deleteDiscoveryAction(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const discoveryId = String(formData.get("discovery_id") ?? "");
  if (!sessionId || !discoveryId) return;

  const supabase = createAdminClient();

  const { data: galleryExercises, error: fetchError } = await supabase
    .from("exercises")
    .select("id, type, config")
    .eq("discovery_id", discoveryId)
    .in("type", GALLERY_EXERCISE_TYPES);
  if (fetchError) throw new Error(fetchError.message);

  const paths = (galleryExercises ?? []).flatMap(
    (ex) => (ex.config as VisualReactionConfig).images?.map((img) => img.path) ?? []
  );
  if (paths.length > 0) {
    const { error: removeError } = await supabase.storage.from(VISUAL_REACTION_BUCKET).remove(paths);
    if (removeError) throw new Error(removeError.message);
  }

  const { data: attendeeReferencesExercises, error: refFetchError } = await supabase
    .from("exercises")
    .select("id")
    .eq("discovery_id", discoveryId)
    .eq("type", "attendee_references");
  if (refFetchError) throw new Error(refFetchError.message);

  const referencePaths = await attendeeReferencePaths(
    supabase,
    (attendeeReferencesExercises ?? []).map((ex) => ex.id)
  );
  if (referencePaths.length > 0) {
    const { error: removeRefError } = await supabase.storage
      .from(ATTENDEE_REFERENCES_BUCKET)
      .remove(referencePaths);
    if (removeRefError) throw new Error(removeRefError.message);
  }

  const { error } = await supabase.from("discoveries").delete().eq("id", discoveryId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Copies every discovery (name/delivery/position) and every item under them
// (type/position/phase/intro_text/config/delivery) to a brand-new session,
// resetting reveal_state to its default and leaving attendees/responses
// behind entirely. Discovery ids are generated up front (rather than read
// back post-insert) so the old->new id map needed to re-point each copied
// exercise's discovery_id doesn't depend on insert-order guarantees. Note
// for visual_reaction: the copied config still points at the original
// exercise's Storage images (they're never deleted or duplicated) -
// removing an image from the new exercise only deletes that specific
// object, so this is safe, just means the two exercises share files until
// someone edits one of their image sets.
export async function duplicateSession(formData: FormData) {
  await requireFacilitator();
  const sourceSessionId = String(formData.get("source_session_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!sourceSessionId || !clientId || !name) return;

  const supabase = createAdminClient();

  const { data: sourceDiscoveries, error: discoveriesFetchError } = await supabase
    .from("discoveries")
    .select("id, name, delivery, position")
    .eq("session_id", sourceSessionId)
    .order("position", { ascending: true });
  if (discoveriesFetchError) throw new Error(discoveriesFetchError.message);

  const { data: sourceExercises, error: fetchError } = await supabase
    .from("exercises")
    .select("discovery_id, type, position, phase, intro_text, delivery, config")
    .eq("session_id", sourceSessionId)
    .order("position", { ascending: true });
  if (fetchError) throw new Error(fetchError.message);

  const { data: newSession, error: sessionError } = await supabase
    .from("sessions")
    .insert({ client_id: clientId, name })
    .select("id")
    .single();
  if (sessionError || !newSession) {
    throw new Error(sessionError?.message ?? "Failed to create session");
  }

  const discoveryIdMap = new Map<string, string>();
  if (sourceDiscoveries && sourceDiscoveries.length > 0) {
    const newDiscoveries = sourceDiscoveries.map((d) => {
      const newId = crypto.randomUUID();
      discoveryIdMap.set(d.id, newId);
      return {
        id: newId,
        session_id: newSession.id,
        name: d.name,
        delivery: d.delivery,
        position: d.position,
      };
    });
    const { error: discoveriesError } = await supabase.from("discoveries").insert(newDiscoveries);
    if (discoveriesError) throw new Error(discoveriesError.message);
  }

  if (sourceExercises && sourceExercises.length > 0) {
    const { error: exercisesError } = await supabase.from("exercises").insert(
      sourceExercises.map((ex) => ({
        session_id: newSession.id,
        discovery_id: discoveryIdMap.get(ex.discovery_id),
        type: ex.type,
        position: ex.position,
        phase: ex.phase,
        intro_text: ex.intro_text,
        delivery: ex.delivery,
        config: ex.config,
      }))
    );
    if (exercisesError) throw new Error(exercisesError.message);
  }

  revalidatePath(`/facilitator/clients/${clientId}`);
  redirect(`/facilitator/sessions/${newSession.id}`);
}

export async function goToResults(formData: FormData) {
  const sessionId = String(formData.get("session_id") ?? "");
  const exerciseId = String(formData.get("exercise_id") ?? "");
  redirect(`/facilitator/sessions/${sessionId}/exercises/${exerciseId}`);
}
