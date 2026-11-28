"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { zipWithIds } from "@/lib/zip-with-ids";
import { moveToTrash } from "@/lib/trash";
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

// Shared by every update*Exercise action - just needs the session_id back
// for revalidatePath, same reasoning as getDiscovery for create actions.
export async function getExerciseSessionId(
  supabase: SupabaseClient,
  exerciseId: string
): Promise<string> {
  const { data, error } = await supabase
    .from("exercises")
    .select("session_id")
    .eq("id", exerciseId)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Exercise not found");
  return data.session_id as string;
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

// Deletes a client outright, taking every session under it (and every
// discovery/exercise/response under those, via `sessions.client_id` ->
// `discoveries.session_id`/`exercises.session_id` -> `responses.exercise_id`
// cascades) with it. Storage images don't cascade with the DB rows, so
// this sweeps them first across every session the client had - same
// cleanup deleteDiscoveryAction already does per-discovery, just scoped
// one level higher.
export async function deleteClientAction(formData: FormData) {
  await requireFacilitator();
  const clientId = String(formData.get("client_id") ?? "");
  if (!clientId) return;

  const supabase = createAdminClient();

  const { data: sessions, error: sessionsError } = await supabase
    .from("sessions")
    .select("id")
    .eq("client_id", clientId);
  if (sessionsError) throw new Error(sessionsError.message);
  const sessionIds = (sessions ?? []).map((s) => s.id);

  if (sessionIds.length > 0) {
    const { data: galleryExercises, error: fetchError } = await supabase
      .from("exercises")
      .select("id, config")
      .in("session_id", sessionIds)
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
      .in("session_id", sessionIds)
      .in("type", ["attendee_references", "question"]);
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
  }

  const { error } = await supabase.from("clients").delete().eq("id", clientId);
  if (error) throw new Error(error.message);

  revalidatePath("/facilitator");
}

// Moves one session, with every discovery, exercise, attendee and response
// under it, to the Trash (see lib/trash.ts): restorable for 24 hours, then
// removed for good along with its uploaded images.
export async function deleteSessionAction(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  if (!sessionId || !clientId) return;

  // Moves to Trash (restorable for 24 hours). Its uploaded images stay put until the trash is emptied.
  await moveToTrash("session", sessionId);

  revalidatePath(`/facilitator/clients/${clientId}`);
  revalidatePath("/facilitator/trash");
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

// Renames a session. Only the session's own name changes - its client,
// discoveries, exercises and responses are untouched. (The name also feeds
// the page title and link preview of the attendee link, so a rename shows
// up there too.)
export async function renameSession(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!sessionId || !name) return;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("sessions")
    .update({ name })
    .eq("id", sessionId)
    .select("client_id")
    .single();
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/clients/${data.client_id}`);
  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Archiving is the same thing as closing a session: it drops out of the client's
// list (still reachable via "Show archived sessions") and attendee links show
// "This session has ended". Unarchiving reopens it.
export async function setSessionArchived(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const archived = String(formData.get("archived") ?? "") === "1";
  if (!sessionId) return;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("sessions")
    .update({ status: archived ? "closed" : "open" })
    .eq("id", sessionId)
    .select("client_id")
    .single();
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/clients/${data.client_id}`);
  revalidatePath(`/facilitator/sessions/${sessionId}`);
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

export async function updatePairExercise(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const pairs = zipWithIds<Pair>(formData.getAll("pair_id") as string[], {
    left: formData.getAll("pair_left") as string[],
    right: formData.getAll("pair_right") as string[],
  }).filter((p) => p.left && p.right);

  if (!exerciseId || pairs.length === 0) return;

  const supabase = createAdminClient();
  const sessionId = await getExerciseSessionId(supabase, exerciseId);

  const { error } = await supabase
    .from("exercises")
    .update({ intro_text: readIntroText(formData), config: { pairs } })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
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

// Shared by every exercise type whose only editable field is intro_text -
// keep_cut has no other config, visual_reaction's images are managed
// separately via ImageManager, not this form.
export async function updateIntroText(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  if (!exerciseId) return;

  const supabase = createAdminClient();
  const sessionId = await getExerciseSessionId(supabase, exerciseId);

  const { error } = await supabase
    .from("exercises")
    .update({ intro_text: readIntroText(formData) })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Saves a visual_reaction exercise's intro text plus its optional button
// wording and instruction line. Merges into the existing config (never
// replaces it) so the uploaded images are untouched; a blank field clears
// that override and attendees see the generic default again.
export async function updateVisualReactionSettings(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  if (!exerciseId) return;

  const supabase = createAdminClient();
  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const text = (key: string) => String(formData.get(key) ?? "").trim() || undefined;
  const config: VisualReactionConfig = {
    ...(exercise.config as VisualReactionConfig),
    upLabel: text("up_label"),
    downLabel: text("down_label"),
    instruction: text("instruction"),
  };

  const { error } = await supabase
    .from("exercises")
    .update({ intro_text: readIntroText(formData), config })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}`);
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

// Shows or hides an exercise's results on the facilitator's screen. Live
// exercises start hidden so the room answers without seeing each other's
// picks, then the facilitator reveals them all at once.
export async function setExerciseReveal(exerciseId: string, revealed: boolean) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("exercises")
    .update({ reveal_state: revealed ? "revealed" : "hidden" })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);
}

// Moves a Write & Vote exercise along: people write, then vote, then the
// results are shown. Attendees' screens follow the stage stored in config.
export async function setWallStage(exerciseId: string, stage: "write" | "vote" | "results") {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: exercise, error: fetchError } = await supabase.from("exercises").select("config").eq("id", exerciseId).single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");
  const { error } = await supabase
    .from("exercises")
    .update({ config: { ...(exercise.config as Record<string, unknown>), stage } })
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

  const config = exercise.config as VisualReactionConfig;
  const images = config.images ?? [];
  const next = images.map((img) => (img.id === imageId ? { ...img, label: label || undefined } : img));

  const { error: updateError } = await supabase
    .from("exercises")
    // Spreads the existing config rather than writing `{ images: next }`
    // alone - this action is shared by visual_reaction (config really is
    // just `{ images }`) and the 4 gallery-based types (GallerySortConfig/
    // GalleryChoiceConfig, which also carry `buckets`/`prompt`); writing
    // only `images` would silently wipe those out from under an
    // already-live exercise.
    .update({ config: { ...config, images: next } })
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

export async function updatePerceptualMapExercise(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const xLeft = String(formData.get("x_left") ?? "").trim();
  const xRight = String(formData.get("x_right") ?? "").trim();
  const yBottom = String(formData.get("y_bottom") ?? "").trim();
  const yTop = String(formData.get("y_top") ?? "").trim();
  const competitors = zipWithIds<Competitor>(formData.getAll("competitor_id") as string[], {
    name: formData.getAll("competitor_name") as string[],
  }).filter((c) => c.name);

  if (!exerciseId || !xLeft || !xRight || !yBottom || !yTop || competitors.length === 0) return;

  const supabase = createAdminClient();
  const sessionId = await getExerciseSessionId(supabase, exerciseId);

  const { error } = await supabase
    .from("exercises")
    .update({
      intro_text: readIntroText(formData),
      config: {
        xAxis: { left: xLeft, right: xRight },
        yAxis: { bottom: yBottom, top: yTop },
        competitors,
      },
    })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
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

export async function updatePriorityRankingExercise(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const items = zipWithIds<RankItem>(formData.getAll("item_id") as string[], {
    label: formData.getAll("item_label") as string[],
  }).filter((i) => i.label);

  if (!exerciseId || items.length < 2) return;

  const supabase = createAdminClient();
  const sessionId = await getExerciseSessionId(supabase, exerciseId);

  const { error } = await supabase
    .from("exercises")
    .update({ intro_text: readIntroText(formData), config: { items } })
    .eq("id", exerciseId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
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

  const config = exercise.config as VisualReactionConfig;
  const existingImages = config.images ?? [];
  let nextOrder = existingImages.reduce((max, img) => Math.max(max, img.order), -1) + 1;

  const newImages: ImageItem[] = [];
  for (const file of files) {
    const isVideo = file.type === "video/mp4" || file.type === "video/webm";
    const ext =
      file.type === "image/png" ? "png"
      : file.type === "image/webp" ? "webp"
      : file.type === "video/mp4" ? "mp4"
      : file.type === "video/webm" ? "webm"
      : "jpg";
    const path = `${exerciseId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(VISUAL_REACTION_BUCKET)
      .upload(path, file, { contentType: file.type });
    if (uploadError) throw new Error(uploadError.message);

    const { data: publicUrlData } = supabase.storage
      .from(VISUAL_REACTION_BUCKET)
      .getPublicUrl(path);

    newImages.push({
      id: crypto.randomUUID(),
      url: publicUrlData.publicUrl,
      path,
      order: nextOrder++,
      ...(isVideo ? { mediaType: "video" as const } : {}),
    });
  }

  const { error: updateError } = await supabase
    .from("exercises")
    // Spread `config` - see updateImageLabel's comment on why this can't
    // just write `{ images: [...] }` for the 4 gallery-based types.
    .update({ config: { ...config, images: [...existingImages, ...newImages] } })
    .eq("id", exerciseId);
  if (updateError) throw new Error(updateError.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}/exercises/${exerciseId}`);
}

// Video bypasses uploadImages entirely. A facilitator's screen-recording or
// phone clip can be tens of MB, and that action's file bytes travel as the
// Server Action's own request body - which runs through Netlify's
// serverless function layer, capped well under what a real video needs
// (this is exactly what broke: an 11MB clip failed silently while every
// image, already resized down to ~1MB, had always fit). Instead the
// browser uploads the file straight to Supabase Storage via a short-lived
// signed URL, and only the resulting path comes back through a Server
// Action to attach it to the exercise's config - see attachVisualReactionMedia.
export async function createVisualReactionUploadUrl(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const extension = String(formData.get("extension") ?? "mp4");
  if (!exerciseId) throw new Error("Missing exercise id");

  const supabase = createAdminClient();
  const path = `${exerciseId}/${crypto.randomUUID()}.${extension}`;

  const { data, error } = await supabase.storage.from(VISUAL_REACTION_BUCKET).createSignedUploadUrl(path);
  if (error) throw new Error(error.message);

  return { path, token: data.token };
}

// Second half of the video upload flow - see createVisualReactionUploadUrl.
// Mirrors uploadImages' own config-update tail, just for one already-uploaded
// file instead of a batch, since the browser already put the bytes in
// Storage itself before calling this.
export async function attachVisualReactionMedia(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const path = String(formData.get("path") ?? "");
  const mediaType = formData.get("media_type") === "video" ? ("video" as const) : ("image" as const);
  if (!exerciseId || !path) return;

  const supabase = createAdminClient();
  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, config")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const config = exercise.config as VisualReactionConfig;
  const existingImages = config.images ?? [];
  const nextOrder = existingImages.reduce((max, img) => Math.max(max, img.order), -1) + 1;

  const { data: publicUrlData } = supabase.storage.from(VISUAL_REACTION_BUCKET).getPublicUrl(path);

  const newImage: ImageItem = {
    id: crypto.randomUUID(),
    url: publicUrlData.publicUrl,
    path,
    order: nextOrder,
    ...(mediaType === "video" ? { mediaType: "video" as const } : {}),
  };

  const { error: updateError } = await supabase
    .from("exercises")
    .update({ config: { ...config, images: [...existingImages, newImage] } })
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

  const config = exercise.config as VisualReactionConfig;
  const images = config.images ?? [];
  const target = images.find((img) => img.id === imageId);
  if (!target) return;

  const { error: removeError } = await supabase.storage
    .from(VISUAL_REACTION_BUCKET)
    .remove([target.path]);
  if (removeError) throw new Error(removeError.message);

  const remaining = images.filter((img) => img.id !== imageId);
  const { error: updateError } = await supabase
    .from("exercises")
    // Spread `config` - see updateImageLabel's comment on why this can't
    // just write `{ images: remaining } `for the 4 gallery-based types.
    .update({ config: { ...config, images: remaining } })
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

  const config = exercise.config as VisualReactionConfig;
  const images = [...(config.images ?? [])].sort((a, b) => a.order - b.order);
  const index = images.findIndex((img) => img.id === imageId);
  const swapWith = index + direction;
  if (index === -1 || swapWith < 0 || swapWith >= images.length) return;

  const tmp = images[index].order;
  images[index].order = images[swapWith].order;
  images[swapWith].order = tmp;

  const { error: updateError } = await supabase
    .from("exercises")
    // Spread `config` - see updateImageLabel's comment on why this can't
    // just write `{ images }` for the 4 gallery-based types.
    .update({ config: { ...config, images } })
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

  // A fresh run starts every Write & Vote question back at the writing step.
  const { data: walls } = await supabase.from("exercises").select("id, config").eq("session_id", sessionId).eq("type", "question");
  for (const w of walls ?? []) {
    const c = (w.config ?? {}) as Record<string, unknown>;
    if (c.kind === "wall" && c.stage && c.stage !== "write") {
      await supabase.from("exercises").update({ config: { ...c, stage: "write" } }).eq("id", w.id);
    }
    // And every hold screen is held again.
    if (c.kind === "hold") await supabase.from("exercises").update({ reveal_state: "hidden" }).eq("id", w.id);
  }

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// Removes ONE attendee and everything they submitted in this session
// (responses cascade via the foreign key). Their uploaded reference photos and
// voice notes are removed from Storage first so nothing is orphaned. Used to
// clear out a test run without touching anyone else's answers.
export async function deleteAttendee(formData: FormData) {
  await requireFacilitator();
  const attendeeId = String(formData.get("attendee_id") ?? "");
  const sessionId = String(formData.get("session_id") ?? "");
  if (!attendeeId || !sessionId) return;

  const supabase = createAdminClient();

  const { data: attendee } = await supabase
    .from("attendees")
    .select("id")
    .eq("id", attendeeId)
    .eq("session_id", sessionId)
    .maybeSingle();
  if (!attendee) return;

  const { data: rows, error: fetchError } = await supabase
    .from("responses")
    .select("payload")
    .eq("attendee_id", attendeeId);
  if (fetchError) throw new Error(fetchError.message);

  const paths: string[] = [];
  for (const row of rows ?? []) {
    const payload = row.payload as AttendeeReferencesResponsePayload & { audio?: { path?: string } };
    for (const r of payload.references ?? []) if (r.path) paths.push(r.path);
    if (payload.audio?.path) paths.push(payload.audio.path);
  }
  if (paths.length > 0) {
    const { error: removeError } = await supabase.storage.from(ATTENDEE_REFERENCES_BUCKET).remove(paths);
    if (removeError) throw new Error(removeError.message);
  }

  const { error } = await supabase.from("attendees").delete().eq("id", attendeeId).eq("session_id", sessionId);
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

  if (exercise.type === "attendee_references" || exercise.type === "question") {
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

// Collects every Storage path attendees have uploaded under the given
// exercises, by reading their submitted responses - reference images from
// attendee_references exercises and voice notes from text questions. Unlike
// every other gallery type, these files never touch `exercises.config`
// (facilitator-authored), only `responses.payload` (attendee-authored), so
// cleanup has to source paths from there instead. Queried in chunks so a
// large delete (a whole client) can't overflow the request URL.
async function attendeeReferencePaths(
  supabase: SupabaseClient,
  exerciseIds: string[]
): Promise<string[]> {
  const paths: string[] = [];
  for (let i = 0; i < exerciseIds.length; i += 50) {
    const { data, error } = await supabase
      .from("responses")
      .select("payload")
      .in("exercise_id", exerciseIds.slice(i, i + 50));
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const payload = row.payload as AttendeeReferencesResponsePayload & { audio?: { path?: string } };
      for (const r of payload.references ?? []) if (r.path) paths.push(r.path);
      if (payload.audio?.path) paths.push(payload.audio.path);
    }
  }
  return paths;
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

// Drag and drop: puts an item where it was dropped, in any phase. `anchorId` is the item it was dropped next
// to (before it, or after it when `after`); with no anchor it goes to the end of the phase. The phase's
// items are renumbered in steps of 10 so their order is exactly what was on screen.
export async function moveExerciseTo(discoveryId: string, exerciseId: string, phase: string | null, anchorId: string | null, after: boolean) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: discovery } = await supabase.from("discoveries").select("session_id").eq("id", discoveryId).single();
  if (!discovery) throw new Error("Discovery not found");
  const { data: items, error } = await supabase
    .from("exercises")
    .select("id, phase, position")
    .eq("discovery_id", discoveryId)
    .order("position", { ascending: true });
  if (error) throw new Error(error.message);
  const all = items ?? [];
  const moved = all.find((i) => i.id === exerciseId);
  if (!moved) return;

  const targetPhase = phase || null;
  const list = all.filter((i) => i.id !== exerciseId && (i.phase ?? null) === targetPhase);
  let at = list.length;
  if (anchorId) {
    const k = list.findIndex((i) => i.id === anchorId);
    if (k !== -1) at = after ? k + 1 : k;
  }
  const base = list.length ? Math.min(...list.map((i) => i.position)) : moved.position;
  const ordered = [...list.slice(0, at), moved, ...list.slice(at)];
  for (let i = 0; i < ordered.length; i++) {
    const row = ordered[i];
    const position = base + i * 10;
    const patch: { position?: number; phase?: string | null } = {};
    if (row.position !== position) patch.position = position;
    if (row.id === exerciseId && (row.phase ?? null) !== targetPhase) patch.phase = targetPhase;
    if (Object.keys(patch).length === 0) continue;
    const { error: updateError } = await supabase.from("exercises").update(patch).eq("id", row.id);
    if (updateError) throw new Error(updateError.message);
  }
  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

// Moves an exercise into a different phase (or to "Unassigned" - empty
// phase). Every create*Exercise action fixes `phase` at creation and no
// update*Exercise action touches it since, so this was previously
// impossible in the UI - the reorder ▲▼ controls only swap position within
// the *same* phase group (see reorderExercise), they never cross phase
// boundaries. Appends to the end of the discovery (global max position + 1,
// same as nextExercisePosition) rather than the end of the target phase
// specifically - safe because sortByPhase groups by phase first and only
// uses position as a same-phase tiebreaker, so a too-high position still
// sorts correctly.
export async function updateExercisePhase(formData: FormData) {
  await requireFacilitator();
  const exerciseId = String(formData.get("exercise_id") ?? "");
  if (!exerciseId) return;
  const phase = readPhase(formData);

  const supabase = createAdminClient();
  const { data: exercise, error: fetchError } = await supabase
    .from("exercises")
    .select("session_id, discovery_id")
    .eq("id", exerciseId)
    .single();
  if (fetchError || !exercise) throw new Error(fetchError?.message ?? "Exercise not found");

  const position = await nextExercisePosition(supabase, exercise.discovery_id);

  const { error: updateError } = await supabase
    .from("exercises")
    .update({ phase, position })
    .eq("id", exerciseId);
  if (updateError) throw new Error(updateError.message);

  revalidatePath(`/facilitator/sessions/${exercise.session_id}`);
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

// Moves a discovery, every item under it and their responses, to the Trash
// (see lib/trash.ts): restorable for 24 hours, then removed for good along
// with its uploaded images.
export async function deleteDiscoveryAction(formData: FormData) {
  await requireFacilitator();
  const sessionId = String(formData.get("session_id") ?? "");
  const discoveryId = String(formData.get("discovery_id") ?? "");
  if (!sessionId || !discoveryId) return;

  // Moves to Trash (restorable for 24 hours). Its uploaded images stay put until the trash is emptied.
  await moveToTrash("discovery", discoveryId);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
  revalidatePath("/facilitator/trash");
}

// Copies every discovery (name/delivery/position) and every item under them
// (type/position/phase/intro_text/config/delivery) to a brand-new session,
// resetting reveal_state to its default and leaving attendees/responses
// behind entirely. Discovery ids are generated up front (rather than read
// back post-insert) so the old->new id map needed to re-point each copied
// exercise's discovery_id doesn't depend on insert-order guarantees. Gallery
// exercises (reaction images, moodboards, ...) also get their own copy of
// every uploaded file - see the copy step below - so the duplicate never
// shares Storage objects with the original.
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
    .select("id, discovery_id, type, position, phase, intro_text, delivery, config")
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
    // New ids are minted up front so a question that points at another
    // exercise (a text question's "view the list" reference) can be
    // re-pointed at that exercise's copy - otherwise the copy would keep
    // pointing back at the original session's exercise and lose its list.
    const exerciseIdMap = new Map<string, string>(sourceExercises.map((ex) => [ex.id as string, crypto.randomUUID()]));

    // Gallery exercises (reaction images, moodboards, ...) get their own copy
    // of every uploaded file, so the two sessions are fully independent:
    // deleting an image, exercise or whole session on one side can never pull
    // the files out from under the other. An image whose source file has
    // already gone missing can't be copied and is left out of the duplicate.
    const galleryConfigs = new Map<string, Record<string, unknown>>();
    for (const ex of sourceExercises) {
      if (!GALLERY_EXERCISE_TYPES.includes(ex.type)) continue;
      const config = { ...(ex.config as Record<string, unknown>) };
      const images = (config.images as ImageItem[] | undefined) ?? [];
      const newExerciseId = exerciseIdMap.get(ex.id as string) as string;
      const copied: ImageItem[] = [];
      for (const image of images) {
        const extension = image.path.split(".").pop() ?? "jpg";
        const newPath = `${newExerciseId}/${crypto.randomUUID()}.${extension}`;
        const { error: copyError } = await supabase.storage
          .from(VISUAL_REACTION_BUCKET)
          .copy(image.path, newPath);
        if (copyError) continue;
        const { data: publicUrlData } = supabase.storage.from(VISUAL_REACTION_BUCKET).getPublicUrl(newPath);
        copied.push({ ...image, path: newPath, url: publicUrlData.publicUrl });
      }
      config.images = copied;
      galleryConfigs.set(ex.id as string, config);
    }

    const { error: exercisesError } = await supabase.from("exercises").insert(
      sourceExercises.map((ex) => {
        const config = { ...(galleryConfigs.get(ex.id as string) ?? (ex.config as Record<string, unknown>)) };
        const referenced = config.referenceExerciseId;
        if (typeof referenced === "string" && exerciseIdMap.has(referenced)) {
          config.referenceExerciseId = exerciseIdMap.get(referenced);
        }
        // A "Predict the room" item points at the exercise it guesses the result of.
        const target = config.targetExerciseId;
        if (typeof target === "string" && exerciseIdMap.has(target)) {
          config.targetExerciseId = exerciseIdMap.get(target);
        }
        // The sentence the room locked in belongs to the room that agreed it - a copy starts blank.
        if (config.kind === "agreed") delete config.agreed;
        // A Write & Vote wall always starts a fresh session back on the writing stage.
        if (config.kind === "wall") config.stage = "write";
        // Items switched off for Present are listed by id, so the copy lists its own items, not the original's.
        if (config.kind === "present_settings" && Array.isArray(config.hidden)) {
          config.hidden = (config.hidden as string[]).filter((id) => exerciseIdMap.has(id)).map((id) => exerciseIdMap.get(id) as string);
        }
        return {
          id: exerciseIdMap.get(ex.id as string),
          session_id: newSession.id,
          discovery_id: discoveryIdMap.get(ex.discovery_id),
          type: ex.type,
          position: ex.position,
          phase: ex.phase,
          intro_text: ex.intro_text,
          delivery: ex.delivery,
          config,
        };
      })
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
