"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { submitWithRetry } from "@/lib/submit-with-retry";
import { resizeImageForUpload } from "@/lib/resize-image";
import { getPhase, sortByPhase, type Phase } from "@/lib/phases";
import { isQuestionComplete, serializeQuestionAnswer, type Draft } from "@/lib/question-logic";
import { HeroGlow } from "./hero-glow";
import { PhaseIntro } from "./phase-intro";
import { DiscoveryHeader } from "./discovery-header";
import { WelcomeGate } from "./welcome-gate";
import { Panel } from "./panel";
import { NavButtons } from "./nav-buttons";
import { QuestionBody } from "./question-body";
import {
  AttendeeReferencesInput,
  ColourReactionInput,
  CompetitiveRatingMatrixInput,
  GalleryChoiceInput,
  GallerySortInput,
  KeepCutInputs,
  PairChoiceInput,
  PerceptualMapGrid,
  PointAllocationInput,
  PriorityRankingList,
  StageReactionInput,
  VisualReactionInput,
} from "./exercise-inputs";
import {
  isGalleryChoiceType,
  isGallerySortType,
  isPairExerciseType,
  type AttendeeReference,
  type ColourReactionConfig,
  type CompetitiveRatingMatrixConfig,
  type Exercise,
  type GalleryChoiceConfig,
  type GallerySortConfig,
  type Pair,
  type PairExerciseConfig,
  type PerceptualMapConfig,
  type Placement,
  type PhaseId,
  type PointAllocationConfig,
  type PriorityRankingConfig,
  type QuestionItemConfig,
  type AttendeeReferencesConfig,
  type ImageItem,
  type StageReactionConfig,
  type VisualReactionConfig,
} from "@/lib/types";

const ATTENDEE_REFERENCES_BUCKET = "attendee-references";

// Fisher-Yates - avoids the config's authored order biasing every
// attendee's starting ranking the same way.
function shuffled<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface StoredAttendee {
  id: string;
  name: string;
}

// exerciseId -> submitted item ids. Pair exercises track one id per pair;
// every other type (including `question` items) uses "" as its one
// sentinel item id, matching responses.item_key for a payload with no
// pairId/imageId.
type Progress = Record<string, string[]>;
const SINGLE_SUBMISSION_ITEM_ID = "";

function isExerciseDone(exercise: Exercise, progress: Progress): boolean {
  const submitted = progress[exercise.id] ?? [];
  if (isPairExerciseType(exercise.type)) {
    const config = exercise.config as PairExerciseConfig;
    return submitted.length >= config.pairs.length;
  }
  if (exercise.type === "visual_reaction" || isGallerySortType(exercise.type)) {
    const config = exercise.config as VisualReactionConfig | GallerySortConfig;
    return submitted.length >= config.images.length;
  }
  if (exercise.type === "journey_stage_reaction") {
    const config = exercise.config as StageReactionConfig;
    return submitted.length >= config.stages.length;
  }
  // A gallery-choice exercise ("pick your one favourite") is otherwise
  // single-submission, but with zero images there's nothing to pick -
  // treat it as done so an attendee never gets stranded on an empty
  // gallery the facilitator hasn't uploaded to yet (same reasoning as
  // visual_reaction/gallery-sort's vacuous "0 >= 0" skip above, just
  // needed explicitly here since this type is otherwise single-submission).
  if (isGalleryChoiceType(exercise.type) && (exercise.config as GalleryChoiceConfig).images.length === 0) {
    return true;
  }
  // question, keep_cut, perceptual_map, priority_ranking, point_allocation,
  // attendee_references, colour_reaction, gallery-choice types,
  // competitive_rating_matrix - single-submission
  return submitted.includes(SINGLE_SUBMISSION_ITEM_ID);
}

// The one shared attendee-facing flow for every discovery, whatever its
// delivery mode - `storageNamespace` is the discovery's own id, keeping
// progress/drafts independent per discovery even for the same attendee on
// the same device (the same person can be part of more than one discovery
// in a session). `items` is already filtered by the caller to just this
// discovery's items (any of the 13 kinds) - see app/discovery/[discoveryId]/page.tsx.
export function DiscoveryFlow({
  sessionId,
  clientName,
  discoveryName,
  items,
  storageNamespace,
  welcomeBody,
}: {
  sessionId: string;
  clientName: string;
  discoveryName: string;
  items: Exercise[];
  storageNamespace: string;
  welcomeBody: string;
}) {
  const supabase = useMemo(() => createClient(), []);

  function attendeeKey() {
    return `dt_attendee_${sessionId}`;
  }
  function progressKey(attendeeId: string) {
    return `dt_${storageNamespace}progress_${sessionId}_${attendeeId}`;
  }
  function draftsKey(attendeeId: string) {
    return `dt_${storageNamespace}drafts_${sessionId}_${attendeeId}`;
  }
  function acknowledgedPhasesKey(attendeeId: string) {
    return `dt_${storageNamespace}phase_${sessionId}_${attendeeId}`;
  }

  function loadAttendee(): StoredAttendee | null {
    try {
      const raw = localStorage.getItem(attendeeKey());
      return raw ? (JSON.parse(raw) as StoredAttendee) : null;
    } catch {
      return null;
    }
  }
  function loadProgress(attendeeId: string): Progress {
    try {
      const raw = localStorage.getItem(progressKey(attendeeId));
      return raw ? (JSON.parse(raw) as Progress) : {};
    } catch {
      return {};
    }
  }
  function loadDrafts(attendeeId: string): Record<string, Draft> {
    try {
      const raw = localStorage.getItem(draftsKey(attendeeId));
      return raw ? (JSON.parse(raw) as Record<string, Draft>) : {};
    } catch {
      return {};
    }
  }
  function loadAcknowledgedPhases(attendeeId: string): PhaseId[] {
    try {
      const raw = localStorage.getItem(acknowledgedPhasesKey(attendeeId));
      return raw ? (JSON.parse(raw) as PhaseId[]) : [];
    } catch {
      return [];
    }
  }

  const sortedItems = useMemo(
    () => sortByPhase(items, (a, b) => a.position - b.position),
    [items]
  );

  const [attendee, setAttendee] = useState<StoredAttendee | null | undefined>(undefined);
  const [nameInput, setNameInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [progress, setProgress] = useState<Progress>({});
  // Ordered list of completed exercise ids - lets "Back" pop the most
  // recent one back into view. Redoing a multi-submission (pair) exercise
  // via Back just clears its whole progress rather than restoring exactly
  // which pair they were on - a deliberate, documented simplification
  // rather than tracking full undo state per pair.
  const [history, setHistory] = useState<string[]>([]);
  const [acknowledgedPhases, setAcknowledgedPhases] = useState<PhaseId[]>([]);

  const [answers, setAnswers] = useState<Record<string, Draft>>({});
  const [selectedSide, setSelectedSide] = useState<"left" | "right" | null>(null);
  const [note, setNote] = useState("");
  const [keepText, setKeepText] = useState("");
  const [cutText, setCutText] = useState("");
  const [reaction, setReaction] = useState<"up" | "down" | null>(null);
  const [imageNote, setImageNote] = useState("");
  const [mapPlacements, setMapPlacements] = useState<Record<string, { x: number; y: number }>>({});
  const [activeCompetitorId, setActiveCompetitorId] = useState<string | null>(null);
  const [rankOrder, setRankOrder] = useState<string[]>([]);
  const [allocations, setAllocations] = useState<Record<string, number>>({});
  const [referenceFiles, setReferenceFiles] = useState<(File | null)[]>([]);
  const [referenceWhys, setReferenceWhys] = useState<string[]>([]);
  const [sortBucketId, setSortBucketId] = useState<string | null>(null);
  const [galleryChoiceImageId, setGalleryChoiceImageId] = useState<string | null>(null);
  const [galleryChoiceNote, setGalleryChoiceNote] = useState("");
  const [colourSelections, setColourSelections] = useState<Record<string, "right" | "wrong">>({});
  const [ratingsMatrix, setRatingsMatrix] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showGap, setShowGap] = useState(false);

  useEffect(() => {
    const stored = loadAttendee();
    setAttendee(stored);
    if (stored) {
      setProgress(loadProgress(stored.id));
      setAnswers(loadDrafts(stored.id));
      setAcknowledgedPhases(loadAcknowledgedPhases(stored.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const currentExercise = useMemo(
    () => sortedItems.find((e) => !isExerciseDone(e, progress)) ?? null,
    [sortedItems, progress]
  );

  const pendingPhase: Phase | null = useMemo(() => {
    if (!currentExercise?.phase) return null;
    if (acknowledgedPhases.includes(currentExercise.phase)) return null;
    return getPhase(currentExercise.phase) ?? null;
  }, [currentExercise, acknowledgedPhases]);

  // Counts real items only - phase-intro screens are a step in the flow
  // but not a "question", so they're excluded from both this and `total`
  // rather than inflating the count shown in the header. Always the
  // 1-based position of the current/upcoming item, whether we're looking
  // at its phase intro or the item itself, so the number never regresses
  // to a confusing "Question 0" on an intro screen.
  const currentStepNumber = useMemo(() => {
    if (!currentExercise) return sortedItems.length;
    const itemIndex = sortedItems.findIndex((i) => i.id === currentExercise.id);
    if (itemIndex === -1) return sortedItems.length;
    return itemIndex + 1;
  }, [sortedItems, currentExercise]);

  function acknowledgePhase() {
    if (!attendee || !pendingPhase) return;
    const next = [...acknowledgedPhases, pendingPhase.id];
    setAcknowledgedPhases(next);
    localStorage.setItem(acknowledgedPhasesKey(attendee.id), JSON.stringify(next));
  }

  const currentPair = useMemo(() => {
    if (!currentExercise || !isPairExerciseType(currentExercise.type)) return null;
    const config = currentExercise.config as PairExerciseConfig;
    const submitted = progress[currentExercise.id] ?? [];
    return config.pairs.find((p) => !submitted.includes(p.id)) ?? null;
  }, [currentExercise, progress]);

  const currentImage = useMemo(() => {
    if (!currentExercise || currentExercise.type !== "visual_reaction") return null;
    const config = currentExercise.config as VisualReactionConfig;
    const submitted = progress[currentExercise.id] ?? [];
    return config.images.find((img) => !submitted.includes(img.id)) ?? null;
  }, [currentExercise, progress]);

  const currentSortImage = useMemo(() => {
    if (!currentExercise || !isGallerySortType(currentExercise.type)) return null;
    const config = currentExercise.config as GallerySortConfig;
    const submitted = progress[currentExercise.id] ?? [];
    return config.images.find((img) => !submitted.includes(img.id)) ?? null;
  }, [currentExercise, progress]);

  const currentStage = useMemo(() => {
    if (!currentExercise || currentExercise.type !== "journey_stage_reaction") return null;
    const config = currentExercise.config as StageReactionConfig;
    const submitted = progress[currentExercise.id] ?? [];
    return config.stages.find((s) => !submitted.includes(s.id)) ?? null;
  }, [currentExercise, progress]);

  useEffect(() => {
    if (currentExercise?.type === "priority_ranking") {
      const config = currentExercise.config as PriorityRankingConfig;
      setRankOrder(shuffled(config.items.map((i) => i.id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExercise?.id]);

  // A `question`-kind "ranking" question needs its draft seeded with the
  // config's item order before QuestionBody can render it (isQuestionComplete
  // requires d.order to already have one entry per item) - mirrors the
  // priority_ranking exercise's rankOrder seeding above, just written into
  // the shared `answers` draft map instead of its own state slice. Skipped
  // if a draft (with an order already) was restored from localStorage, so
  // resuming mid-answer doesn't get clobbered.
  useEffect(() => {
    if (currentExercise?.type !== "question") return;
    const config = currentExercise.config as QuestionItemConfig;
    if (config.kind !== "ranking") return;
    const id = currentExercise.id;
    setAnswers((prev) => {
      if (prev[id]?.order) return prev;
      const next = { ...prev, [id]: { ...prev[id], order: (config.items ?? []).map((i) => i.id) } };
      if (attendee) localStorage.setItem(draftsKey(attendee.id), JSON.stringify(next));
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExercise?.id]);

  function moveRankItem(index: number, direction: -1 | 1) {
    setRankOrder((prev) => {
      const swapWith = index + direction;
      if (swapWith < 0 || swapWith >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[swapWith]] = [next[swapWith], next[index]];
      return next;
    });
  }

  function recordSubmission(exerciseId: string, itemId: string, wholeExerciseDone: boolean) {
    const next: Progress = { ...progress, [exerciseId]: [...(progress[exerciseId] ?? []), itemId] };
    setProgress(next);
    localStorage.setItem(progressKey(attendee!.id), JSON.stringify(next));
    if (wholeExerciseDone) {
      const nextHistory = [...history, exerciseId];
      setHistory(nextHistory);
    }
  }

  function setDraft(id: string, patch: Partial<Draft>) {
    setAnswers((prev) => {
      const next = { ...prev, [id]: { ...prev[id], ...patch } };
      if (attendee) localStorage.setItem(draftsKey(attendee.id), JSON.stringify(next));
      return next;
    });
  }
  function setRow(id: string, rowId: string, value: number) {
    setAnswers((prev) => {
      const next = {
        ...prev,
        [id]: { ...prev[id], rows: { ...prev[id]?.rows, [rowId]: value } },
      };
      if (attendee) localStorage.setItem(draftsKey(attendee.id), JSON.stringify(next));
      return next;
    });
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const name = nameInput.trim();
    if (!name) return;

    setJoining(true);
    setJoinError(null);
    const id = crypto.randomUUID();

    try {
      await submitWithRetry(supabase, "attendees", { id, session_id: sessionId, name });
      const record = { id, name };
      localStorage.setItem(attendeeKey(), JSON.stringify(record));
      setAttendee(record);
    } catch {
      setJoinError("Couldn't start — check your connection and try again.");
    } finally {
      setJoining(false);
    }
  }

  // Un-does the most recently completed item so it becomes current again.
  // For a multi-submission (pair) exercise this clears its whole progress
  // rather than restoring exactly which pair they were on - see the
  // `history` state comment above. If nothing's been completed yet (fresh
  // start of a phase), there's no item to pop - instead, if the upcoming
  // item's phase has already been acknowledged (i.e. we're looking at that
  // phase's first question), un-acknowledge it so Back re-shows that
  // phase's intro screen instead of doing nothing.
  function goBack() {
    setShowGap(false);
    setSubmitError(null);
    const last = history[history.length - 1];
    if (last) {
      const nextHistory = history.slice(0, -1);
      setHistory(nextHistory);
      const nextProgress = { ...progress };
      delete nextProgress[last];
      setProgress(nextProgress);
      if (attendee) localStorage.setItem(progressKey(attendee.id), JSON.stringify(nextProgress));
      return;
    }
    if (currentExercise?.phase && attendee) {
      const nextAcknowledged = acknowledgedPhases.filter((p) => p !== currentExercise.phase);
      setAcknowledgedPhases(nextAcknowledged);
      localStorage.setItem(acknowledgedPhasesKey(attendee.id), JSON.stringify(nextAcknowledged));
    }
  }

  async function handleQuestionSubmit() {
    if (!attendee || !currentExercise) return;
    const q = currentExercise.config as QuestionItemConfig;
    const d = answers[currentExercise.id];
    if (!isQuestionComplete(q, d)) {
      setShowGap(true);
      return;
    }
    setShowGap(false);
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: serializeQuestionAnswer(q, d ?? {}),
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePairSubmit() {
    if (!attendee || !currentExercise || !currentPair || !selectedSide) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { pairId: currentPair.id, choice: selectedSide, ...(note.trim() ? { note: note.trim() } : {}) },
      });
      const config = currentExercise.config as PairExerciseConfig;
      const submittedCount = (progress[currentExercise.id]?.length ?? 0) + 1;
      recordSubmission(currentExercise.id, currentPair.id, submittedCount >= config.pairs.length);
      setSelectedSide(null);
      setNote("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleKeepCutSubmit() {
    if (!attendee || !currentExercise) return;
    const keep = keepText.trim();
    const cut = cutText.trim();
    if (!keep || !cut) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { keep, cut },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setKeepText("");
      setCutText("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleImageSubmit() {
    if (!attendee || !currentExercise || !currentImage || !reaction) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: {
          imageId: currentImage.id,
          reaction,
          ...(imageNote.trim() ? { note: imageNote.trim() } : {}),
        },
      });
      const config = currentExercise.config as VisualReactionConfig;
      const submittedCount = (progress[currentExercise.id]?.length ?? 0) + 1;
      recordSubmission(currentExercise.id, currentImage.id, submittedCount >= config.images.length);
      setReaction(null);
      setImageNote("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMapSubmit() {
    if (!attendee || !currentExercise) return;
    const config = currentExercise.config as PerceptualMapConfig;
    if (config.competitors.some((c) => !mapPlacements[c.id])) return;
    setSubmitting(true);
    setSubmitError(null);
    const placements: Placement[] = config.competitors.map((c) => ({
      competitorId: c.id,
      x: mapPlacements[c.id].x,
      y: mapPlacements[c.id].y,
    }));
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { placements },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setMapPlacements({});
      setActiveCompetitorId(null);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRankingSubmit() {
    if (!attendee || !currentExercise || rankOrder.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { order: rankOrder },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePointAllocationSubmit() {
    if (!attendee || !currentExercise) return;
    const config = currentExercise.config as PointAllocationConfig;
    const used = config.items.reduce((sum, item) => sum + (allocations[item.id] ?? 0), 0);
    if (used !== config.totalPoints) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: {
          allocations: config.items.map((item) => ({ itemId: item.id, points: allocations[item.id] ?? 0 })),
        },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setAllocations({});
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // The one attendee-facing write that touches Storage directly (every
  // other type only ever writes to `responses`) - uploads happen straight
  // from the browser via the anon client, same as the response insert
  // itself, guarded by the anon-insert-only policy on the
  // `attendee-references` bucket (0010_new_exercise_types.sql).
  async function handleAttendeeReferencesSubmit() {
    if (!attendee || !currentExercise) return;
    const complete = referenceFiles
      .map((file, i) => ({ file, why: referenceWhys[i]?.trim() ?? "" }))
      .filter((r): r is { file: File; why: string } => Boolean(r.file) && Boolean(r.why));
    if (complete.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const references: AttendeeReference[] = [];
      for (const { file, why } of complete) {
        const resized = await resizeImageForUpload(file);
        const path = `${currentExercise.id}/${attendee.id}/${crypto.randomUUID()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from(ATTENDEE_REFERENCES_BUCKET)
          .upload(path, resized, { contentType: resized.type });
        if (uploadError) throw uploadError;
        const { data: publicUrlData } = supabase.storage.from(ATTENDEE_REFERENCES_BUCKET).getPublicUrl(path);
        references.push({ url: publicUrlData.publicUrl, path, why });
      }
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { references },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setReferenceFiles([]);
      setReferenceWhys([]);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGallerySortSubmit() {
    if (!attendee || !currentExercise || !currentSortImage || !sortBucketId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { imageId: currentSortImage.id, bucketId: sortBucketId },
      });
      const config = currentExercise.config as GallerySortConfig;
      const submittedCount = (progress[currentExercise.id]?.length ?? 0) + 1;
      recordSubmission(currentExercise.id, currentSortImage.id, submittedCount >= config.images.length);
      setSortBucketId(null);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGalleryChoiceSubmit() {
    if (!attendee || !currentExercise || !galleryChoiceImageId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: {
          imageId: galleryChoiceImageId,
          ...(galleryChoiceNote.trim() ? { note: galleryChoiceNote.trim() } : {}),
        },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setGalleryChoiceImageId(null);
      setGalleryChoiceNote("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleColourReactionSubmit() {
    if (!attendee || !currentExercise) return;
    const right = Object.entries(colourSelections).filter(([, v]) => v === "right").map(([sid]) => sid);
    const wrong = Object.entries(colourSelections).filter(([, v]) => v === "wrong").map(([sid]) => sid);
    if (right.length === 0 && wrong.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { right, wrong },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setColourSelections({});
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStageReactionSubmit() {
    if (!attendee || !currentExercise || !currentStage || !reaction) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: {
          itemId: currentStage.id,
          reaction,
          ...(imageNote.trim() ? { note: imageNote.trim() } : {}),
        },
      });
      const config = currentExercise.config as StageReactionConfig;
      const submittedCount = (progress[currentExercise.id]?.length ?? 0) + 1;
      recordSubmission(currentExercise.id, currentStage.id, submittedCount >= config.stages.length);
      setReaction(null);
      setImageNote("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRatingMatrixSubmit() {
    if (!attendee || !currentExercise) return;
    const config = currentExercise.config as CompetitiveRatingMatrixConfig;
    const complete = config.competitors.every((c) =>
      config.traits.every((t) => ratingsMatrix[`${c.id}:${t.id}`])
    );
    if (!complete) return;
    setSubmitting(true);
    setSubmitError(null);
    const ratings = config.competitors.flatMap((c) =>
      config.traits.map((t) => ({ competitorId: c.id, traitId: t.id, value: ratingsMatrix[`${c.id}:${t.id}`] }))
    );
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { ratings },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID, true);
      setRatingsMatrix({});
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (attendee === undefined) return null;

  if (!attendee) {
    return (
      <WelcomeGate
        clientName={clientName}
        discoveryName={discoveryName}
        heading="Welcome"
        body={welcomeBody}
        nameInput={nameInput}
        onNameInputChange={setNameInput}
        onSubmit={handleJoin}
        joining={joining}
        joinError={joinError}
      />
    );
  }

  if (!currentExercise) {
    const nothingYet = items.length === 0;
    return (
      <main className="relative isolate flex min-h-screen flex-col items-center justify-center overflow-hidden bg-ink p-6 text-white">
        <HeroGlow />
        <div className="relative z-10 w-full max-w-xl">
          <Panel className="flex flex-col items-center gap-3 p-8 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset */}
            <img src="/brand/emoji/heart-eyes_3.png" alt="" className="mb-2 h-40 w-40 object-contain" />
            <h1 className="font-display text-5xl leading-tight text-brand">
              {nothingYet ? "Nothing here yet" : "Thank you!"}
            </h1>
            <p className="text-white/70">
              {nothingYet
                ? "The facilitator hasn't added anything yet — check back soon."
                : "Your answers are in. We'll pick it up together at the session."}
            </p>
          </Panel>
        </div>
      </main>
    );
  }

  const isQuestion = currentExercise.type === "question";
  const questionConfig = isQuestion ? (currentExercise.config as QuestionItemConfig) : null;
  const questionDraft = questionConfig ? answers[currentExercise.id] : undefined;
  const questionMissing = showGap && questionConfig !== null && !isQuestionComplete(questionConfig, questionDraft);

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-ink px-6 py-16 text-white">
      <HeroGlow />
      <div className="relative z-10 mx-auto max-w-xl">
        <Panel className="flex min-h-[75vh] flex-col p-8">
          <DiscoveryHeader
            clientName={clientName}
            discoveryName={discoveryName}
            current={currentStepNumber}
            total={sortedItems.length}
            currentPhase={currentExercise.phase ? (getPhase(currentExercise.phase) ?? null) : null}
          />

          <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
            {pendingPhase ? (
              <>
                <PhaseIntro phase={pendingPhase} />
                <div className="mt-6 w-full">
                  <NavButtons
                    onBack={goBack}
                    backHidden={history.length === 0}
                    onNext={acknowledgePhase}
                    nextLabel="Let's go"
                  />
                </div>
              </>
            ) : isQuestion && questionConfig ? (
              <>
                <p className="text-[1.3rem] font-medium leading-snug text-white">
                  {questionConfig.text}
                  {questionMissing && (
                    <span className="ml-2 align-middle text-xs font-semibold uppercase tracking-wide text-brand">
                      needs an answer
                    </span>
                  )}
                </p>
                {questionConfig.help && <p className="text-sm text-white/50">{questionConfig.help}</p>}
                <div className="mt-4 w-full text-left">
                  <QuestionBody
                    q={questionConfig}
                    d={questionDraft}
                    setDraft={(patch) => setDraft(currentExercise.id, patch)}
                    setRow={(rowId, value) => setRow(currentExercise.id, rowId, value)}
                  />
                </div>
                <div className="mt-6 w-full">
                  <NavButtons
                    onBack={goBack}
                    backHidden={history.length === 0 && !currentExercise.phase}
                    backDisabled={submitting}
                    onNext={handleQuestionSubmit}
                    nextDisabled={submitting}
                    nextLabel={submitting ? "Submitting…" : "Next"}
                  />
                  {submitError && (
                    <p className="pt-3 text-sm text-red-300">
                      {submitError}{" "}
                      <button onClick={handleQuestionSubmit} className="underline">
                        Retry
                      </button>
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                {currentExercise.intro_text && (
                  <p className="mb-4 max-w-md text-white/70">{currentExercise.intro_text}</p>
                )}
                <ExerciseBody
                  exercise={currentExercise}
                  currentPair={currentPair}
                  selectedSide={selectedSide}
                  onSelectSide={setSelectedSide}
                  note={note}
                  onNoteChange={setNote}
                  onPairSubmit={handlePairSubmit}
                  keepText={keepText}
                  cutText={cutText}
                  onKeepChange={setKeepText}
                  onCutChange={setCutText}
                  onKeepCutSubmit={handleKeepCutSubmit}
                  currentImage={currentImage}
                  reaction={reaction}
                  onReaction={setReaction}
                  imageNote={imageNote}
                  onImageNoteChange={setImageNote}
                  onImageSubmit={handleImageSubmit}
                  mapPlacements={mapPlacements}
                  activeCompetitorId={activeCompetitorId}
                  onSelectCompetitor={setActiveCompetitorId}
                  setMapPlacements={setMapPlacements}
                  setActiveCompetitorId={setActiveCompetitorId}
                  onMapSubmit={handleMapSubmit}
                  rankOrder={rankOrder}
                  onMoveRankItem={moveRankItem}
                  onRankingSubmit={handleRankingSubmit}
                  allocations={allocations}
                  onAllocationChange={(itemId, points) =>
                    setAllocations((prev) => ({ ...prev, [itemId]: points }))
                  }
                  onPointAllocationSubmit={handlePointAllocationSubmit}
                  referenceFiles={referenceFiles}
                  referenceWhys={referenceWhys}
                  onReferenceFileChange={(index, file) =>
                    setReferenceFiles((prev) => {
                      const next = [...prev];
                      next[index] = file;
                      return next;
                    })
                  }
                  onReferenceWhyChange={(index, value) =>
                    setReferenceWhys((prev) => {
                      const next = [...prev];
                      next[index] = value;
                      return next;
                    })
                  }
                  onAttendeeReferencesSubmit={handleAttendeeReferencesSubmit}
                  currentSortImage={currentSortImage}
                  sortBucketId={sortBucketId}
                  onSelectSortBucket={setSortBucketId}
                  onGallerySortSubmit={handleGallerySortSubmit}
                  galleryChoiceImageId={galleryChoiceImageId}
                  onSelectGalleryChoiceImage={setGalleryChoiceImageId}
                  galleryChoiceNote={galleryChoiceNote}
                  onGalleryChoiceNoteChange={setGalleryChoiceNote}
                  onGalleryChoiceSubmit={handleGalleryChoiceSubmit}
                  colourSelections={colourSelections}
                  onToggleColour={(swatchId) =>
                    setColourSelections((prev) => {
                      const current = prev[swatchId];
                      const next = { ...prev };
                      if (current === "right") next[swatchId] = "wrong";
                      else if (current === "wrong") delete next[swatchId];
                      else next[swatchId] = "right";
                      return next;
                    })
                  }
                  onColourReactionSubmit={handleColourReactionSubmit}
                  currentStage={currentStage}
                  onStageReactionSubmit={handleStageReactionSubmit}
                  ratingsMatrix={ratingsMatrix}
                  onRateMatrixCell={(competitorId, traitId, value) =>
                    setRatingsMatrix((prev) => ({ ...prev, [`${competitorId}:${traitId}`]: value }))
                  }
                  onRatingMatrixSubmit={handleRatingMatrixSubmit}
                  submitting={submitting}
                  submitError={submitError}
                />
                {/* Back-only footer - each of the 6 exercise types embeds its
                    own type-specific submit button inline, so this just adds
                    a consistent way back to the previous item/phase intro. */}
                <div className="mt-6 w-full">
                  <NavButtons
                    onBack={goBack}
                    backHidden={history.length === 0 && !currentExercise.phase}
                    backDisabled={submitting}
                  />
                </div>
              </>
            )}
          </div>
        </Panel>
      </div>
    </main>
  );
}

// Dispatches to the right presentational input for the current exercise's
// type (the 6 non-question kinds) - kept as one component so that big
// switch doesn't bury the header/phase-gate JSX above it in DiscoveryFlow's
// return, same reasoning as QuestionBody being its own component.
function ExerciseBody({
  exercise,
  currentPair,
  selectedSide,
  onSelectSide,
  note,
  onNoteChange,
  onPairSubmit,
  keepText,
  cutText,
  onKeepChange,
  onCutChange,
  onKeepCutSubmit,
  currentImage,
  reaction,
  onReaction,
  imageNote,
  onImageNoteChange,
  onImageSubmit,
  mapPlacements,
  activeCompetitorId,
  onSelectCompetitor,
  setMapPlacements,
  setActiveCompetitorId,
  onMapSubmit,
  rankOrder,
  onMoveRankItem,
  onRankingSubmit,
  allocations,
  onAllocationChange,
  onPointAllocationSubmit,
  referenceFiles,
  referenceWhys,
  onReferenceFileChange,
  onReferenceWhyChange,
  onAttendeeReferencesSubmit,
  currentSortImage,
  sortBucketId,
  onSelectSortBucket,
  onGallerySortSubmit,
  galleryChoiceImageId,
  onSelectGalleryChoiceImage,
  galleryChoiceNote,
  onGalleryChoiceNoteChange,
  onGalleryChoiceSubmit,
  colourSelections,
  onToggleColour,
  onColourReactionSubmit,
  currentStage,
  onStageReactionSubmit,
  ratingsMatrix,
  onRateMatrixCell,
  onRatingMatrixSubmit,
  submitting,
  submitError,
}: {
  exercise: Exercise;
  currentPair: Pair | null;
  selectedSide: "left" | "right" | null;
  onSelectSide: (side: "left" | "right") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onPairSubmit: () => void;
  keepText: string;
  cutText: string;
  onKeepChange: (v: string) => void;
  onCutChange: (v: string) => void;
  onKeepCutSubmit: () => void;
  currentImage: { id: string; url: string; label?: string } | null;
  reaction: "up" | "down" | null;
  onReaction: (r: "up" | "down") => void;
  imageNote: string;
  onImageNoteChange: (v: string) => void;
  onImageSubmit: () => void;
  mapPlacements: Record<string, { x: number; y: number }>;
  activeCompetitorId: string | null;
  onSelectCompetitor: (id: string | null) => void;
  setMapPlacements: React.Dispatch<React.SetStateAction<Record<string, { x: number; y: number }>>>;
  setActiveCompetitorId: (id: string | null) => void;
  onMapSubmit: () => void;
  rankOrder: string[];
  onMoveRankItem: (index: number, direction: -1 | 1) => void;
  onRankingSubmit: () => void;
  allocations: Record<string, number>;
  onAllocationChange: (itemId: string, points: number) => void;
  onPointAllocationSubmit: () => void;
  referenceFiles: (File | null)[];
  referenceWhys: string[];
  onReferenceFileChange: (index: number, file: File | null) => void;
  onReferenceWhyChange: (index: number, value: string) => void;
  onAttendeeReferencesSubmit: () => void;
  currentSortImage: ImageItem | null;
  sortBucketId: string | null;
  onSelectSortBucket: (id: string) => void;
  onGallerySortSubmit: () => void;
  galleryChoiceImageId: string | null;
  onSelectGalleryChoiceImage: (id: string) => void;
  galleryChoiceNote: string;
  onGalleryChoiceNoteChange: (v: string) => void;
  onGalleryChoiceSubmit: () => void;
  colourSelections: Record<string, "right" | "wrong">;
  onToggleColour: (swatchId: string) => void;
  onColourReactionSubmit: () => void;
  currentStage: { id: string; label: string } | null;
  onStageReactionSubmit: () => void;
  ratingsMatrix: Record<string, number>;
  onRateMatrixCell: (competitorId: string, traitId: string, value: number) => void;
  onRatingMatrixSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  if (exercise.type === "keep_cut") {
    return (
      <KeepCutInputs
        keepText={keepText}
        cutText={cutText}
        onKeepChange={onKeepChange}
        onCutChange={onCutChange}
        onSubmit={onKeepCutSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "visual_reaction" && currentImage) {
    return (
      <VisualReactionInput
        imageUrl={currentImage.url}
        label={currentImage.label}
        reaction={reaction}
        onReaction={onReaction}
        note={imageNote}
        onNoteChange={onImageNoteChange}
        onSubmit={onImageSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "perceptual_map") {
    const config = exercise.config as PerceptualMapConfig;

    function handleGridClick(e: React.MouseEvent<HTMLDivElement>) {
      if (!activeCompetitorId) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
      setMapPlacements((prev) => {
        const next = { ...prev, [activeCompetitorId]: { x, y } };
        const nextUnplaced = config.competitors.find((c) => !next[c.id]);
        setActiveCompetitorId(nextUnplaced ? nextUnplaced.id : null);
        return next;
      });
    }

    return (
      <PerceptualMapGrid
        config={config}
        placements={mapPlacements}
        activeCompetitorId={activeCompetitorId}
        onGridClick={handleGridClick}
        onSelectCompetitor={onSelectCompetitor}
        onSubmit={onMapSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "priority_ranking") {
    const config = exercise.config as PriorityRankingConfig;
    const labelById = new Map(config.items.map((item) => [item.id, item.label]));
    return (
      <PriorityRankingList
        order={rankOrder}
        labelById={labelById}
        onMove={onMoveRankItem}
        onSubmit={onRankingSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "point_allocation") {
    const config = exercise.config as PointAllocationConfig;
    return (
      <PointAllocationInput
        items={config.items}
        totalPoints={config.totalPoints}
        allocations={allocations}
        onChange={onAllocationChange}
        onSubmit={onPointAllocationSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "attendee_references") {
    const config = exercise.config as AttendeeReferencesConfig;
    return (
      <AttendeeReferencesInput
        maxReferences={config.maxReferences}
        files={referenceFiles}
        whys={referenceWhys}
        onFileChange={onReferenceFileChange}
        onWhyChange={onReferenceWhyChange}
        onSubmit={onAttendeeReferencesSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (isGallerySortType(exercise.type) && currentSortImage) {
    const config = exercise.config as GallerySortConfig;
    return (
      <GallerySortInput
        image={currentSortImage}
        buckets={config.buckets}
        selectedBucketId={sortBucketId}
        onSelectBucket={onSelectSortBucket}
        onSubmit={onGallerySortSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (isGalleryChoiceType(exercise.type)) {
    const config = exercise.config as GalleryChoiceConfig;
    return (
      <GalleryChoiceInput
        images={config.images}
        prompt={config.prompt}
        selectedImageId={galleryChoiceImageId}
        onSelectImage={onSelectGalleryChoiceImage}
        note={galleryChoiceNote}
        onNoteChange={onGalleryChoiceNoteChange}
        onSubmit={onGalleryChoiceSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "colour_reaction") {
    const config = exercise.config as ColourReactionConfig;
    return (
      <ColourReactionInput
        swatches={config.swatches}
        selections={colourSelections}
        onToggle={onToggleColour}
        onSubmit={onColourReactionSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "journey_stage_reaction" && currentStage) {
    return (
      <StageReactionInput
        label={currentStage.label}
        reaction={reaction}
        onReaction={onReaction}
        note={imageNote}
        onNoteChange={onImageNoteChange}
        onSubmit={onStageReactionSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "competitive_rating_matrix") {
    const config = exercise.config as CompetitiveRatingMatrixConfig;
    return (
      <CompetitiveRatingMatrixInput
        competitors={config.competitors}
        traits={config.traits}
        ratings={ratingsMatrix}
        onRate={onRateMatrixCell}
        onSubmit={onRatingMatrixSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (currentPair) {
    return (
      <PairChoiceInput
        pair={currentPair}
        selectedSide={selectedSide}
        onSelectSide={onSelectSide}
        note={note}
        onNoteChange={onNoteChange}
        onSubmit={onPairSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  return null;
}
