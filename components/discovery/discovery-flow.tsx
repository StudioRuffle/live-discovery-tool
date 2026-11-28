"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { normalizeLink } from "@/lib/links";
import { submitWithRetry as submitRow } from "@/lib/submit-with-retry";
import { resizeImageForUpload } from "@/lib/resize-image";
import { getPhase, PHASES, sortByPhase, type Phase } from "@/lib/phases";
import { estimateMinutes } from "@/lib/discovery-timing";
import type { AudioClip } from "./audio-recorder";
import { isQuestionComplete, isWeakTextAnswer, serializeQuestionAnswer, type Draft } from "@/lib/question-logic";
import { HeroGlow } from "./hero-glow";
import { PhaseIntro } from "./phase-intro";
import { DiscoveryHeader } from "./discovery-header";
import { WelcomeGate } from "./welcome-gate";
import { Reveal } from "./reveal";
import { CompletionRing } from "./completion-ring";
import { Panel } from "./panel";
import { FooterSlotContext } from "./footer-slot";
import { NavButtons } from "./nav-buttons";
import { parseIntroText } from "@/lib/intro-text";
import { QuestionExample } from "./question-example";
import { QuestionBody } from "./question-body";
import { PredictInput, WallInput } from "./live-extras";
import {
  AttendeeReferencesInput,
  ColourReactionInput,
  CompetitiveRatingMatrixInput,
  GalleryChoiceInput,
  GallerySortInput,
  KeepCutInputs,
  PairChoiceInput,
  WordPairsInput,
  PerceptualMapGrid,
  PointAllocationInput,
  PriorityRankingList,
  SacredCowsInput,
  StageReactionInput,
  VisualReactionInput,
} from "./exercise-inputs";
import { ScorecardInput } from "./scorecard-input";
import { SeatsInput } from "./seats-input";
import { PersonalityInput } from "./personality-input";
import { HoldInput } from "./hold-input";
import { seatLayout } from "@/lib/seats";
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
  type AudioNote,
  type ImageItem,
  type SacredCowsConfig,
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

// Resolves a text question's referenceExerciseId to the live items of
// whatever it points at - a priority_ranking exercise, or a ranking-kind
// question, both sharing the same `{id, label}[]` shape. Always reads the
// current config from `allItems` (already loaded for this whole discovery),
// never a stored copy, so an edit to the referenced list is reflected here
// automatically.
function resolveReferenceItems(
  exerciseId: string | undefined,
  allItems: Exercise[]
): { id: string; label: string }[] | null {
  if (!exerciseId) return null;
  const exercise = allItems.find((i) => i.id === exerciseId);
  if (!exercise) return null;
  if (exercise.type === "priority_ranking") {
    return (exercise.config as PriorityRankingConfig).items ?? null;
  }
  if (exercise.type === "point_allocation") {
    return (exercise.config as PointAllocationConfig).items ?? null;
  }
  if (exercise.type === "question") {
    const config = exercise.config as QuestionItemConfig;
    if (config.kind === "ranking") return config.items ?? null;
  }
  return null;
}

// "6 questions, about 6 minutes" for a phase-intro screen. Same generous
// ~65 seconds per item as the welcome screen's estimate.
function phaseStats(items: Exercise[], phaseId: PhaseId): string | undefined {
  const phaseItems = items.filter((i) => i.phase === phaseId);
  const count = phaseItems.length;
  if (count === 0) return undefined;
  // Same weighting as the welcome screen's total (lib/discovery-timing.ts),
  // rounded to the nearest minute rather than 5 - a phase is usually only a
  // few questions, and rounding that to the nearest 5 would read as "0
  // minutes" or badly overshoot a short phase.
  const minutes = estimateMinutes(phaseItems, 1);
  return `${count} ${count === 1 ? "question" : "questions"} · about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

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
  if (exercise.type === "sacred_cows") {
    const config = exercise.config as SacredCowsConfig;
    return submitted.length >= config.items.length;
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

// An exercise with nothing in it (no images uploaded yet, no pairs, and so on)
// counts as done from the start, so attendees skip straight past it. Back has to
// skip it too: reopening something that is instantly "done" again would leave the
// Back button looking like it does nothing.
function isEmptyExercise(exercise: Exercise): boolean {
  if (isPairExerciseType(exercise.type)) return ((exercise.config as PairExerciseConfig).pairs?.length ?? 0) === 0;
  if (exercise.type === "visual_reaction" || isGallerySortType(exercise.type) || isGalleryChoiceType(exercise.type)) {
    return ((exercise.config as VisualReactionConfig | GallerySortConfig).images?.length ?? 0) === 0;
  }
  if (exercise.type === "journey_stage_reaction") return ((exercise.config as StageReactionConfig).stages?.length ?? 0) === 0;
  if (exercise.type === "sacred_cows") return ((exercise.config as SacredCowsConfig).items?.length ?? 0) === 0;
  return false;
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
  eventName,
  items,
  storageNamespace,
  welcomeBody,
  welcomeExpect,
  completionBody,
}: {
  sessionId: string;
  clientName: string;
  discoveryName: string;
  // The session's own name (e.g. "EDGE Pre-Discovery") - shown in the header
  // in preference to "client - discovery", which reads as the wrong name to
  // the people answering.
  eventName?: string;
  items: Exercise[];
  storageNamespace: string;
  welcomeBody: string;
  welcomeExpect?: string[];
  // The line under "Thank you!" on the end screen. Omitted for live workshops, where the
  // room is already together and the next step is the strategy, not another session.
  completionBody?: string;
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
  // The facilitator can delete an attendee while this browser still remembers them. Every answer would then
  // fail to save, so forget them and show the join screen again, where any name can be used.
  function forgetAttendee(old: StoredAttendee | null) {
    try {
      localStorage.removeItem(attendeeKey());
      if (old) {
        localStorage.removeItem(progressKey(old.id));
        localStorage.removeItem(draftsKey(old.id));
        localStorage.removeItem(acknowledgedPhasesKey(old.id));
      }
    } catch {
      // storage unavailable: nothing to forget
    }
    setProgress({});
    setAnswers({});
    setAcknowledgedPhases([]);
    setAttendee(null);
  }
  async function submitWithRetry(...args: Parameters<typeof submitRow>) {
    try {
      return await submitRow(...args);
    } catch (e) {
      // A foreign-key error on the attendee means the answer points at a person who has been deleted.
      if (args[1] === "responses" && /violates foreign key constraint "[^"]*attendee/i.test(e instanceof Error ? e.message : "")) forgetAttendee(loadAttendee());
      throw e;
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
  const [acknowledgedPhases, setAcknowledgedPhases] = useState<PhaseId[]>([]);
  // Which way the attendee last travelled, so the next screen can slide in
  // from the matching side (Next from the right, Back from the left).
  const [stepDirection, setStepDirection] = useState<"forward" | "back">("forward");

  const [answers, setAnswers] = useState<Record<string, Draft>>({});
  const [selectedSide, setSelectedSide] = useState<"left" | "right" | null>(null);
  // Word pairs are answered all on one screen: pair id -> side.
  const [pairAnswers, setPairAnswers] = useState<Record<string, "left" | "right">>({});
  const [pairNote, setPairNote] = useState("");
  // The empty spot beside Back in an exercise footer, where its own submit button lands.
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null);
  const [note, setNote] = useState("");
  const [keepText, setKeepText] = useState("");
  const [cutText, setCutText] = useState("");
  const [reaction, setReaction] = useState<"up" | "down" | null>(null);
  const [imageNote, setImageNote] = useState("");
  const [mapPlacements, setMapPlacements] = useState<Record<string, { x: number; y: number }>>({});
  const [activeCompetitorId, setActiveCompetitorId] = useState<string | null>(null);
  // Priority ranking: the shuffled order the items are shown in, and the ids the
  // attendee has ranked so far, in the order they tapped them.
  const [rankOrder, setRankOrder] = useState<string[]>([]);
  const [rankPicks, setRankPicks] = useState<string[]>([]);
  const [allocations, setAllocations] = useState<Record<string, number>>({});
  const [referenceFiles, setReferenceFiles] = useState<(File | null)[]>([]);
  const [referenceLinks, setReferenceLinks] = useState<string[]>([]);
  const [referenceWhys, setReferenceWhys] = useState<string[]>([]);
  // In-progress voice notes, one per reference slot - uploaded (via the
  // same uploadVoiceNote/uploadedClips machinery as a text question's
  // allowAudio) when the whole exercise is submitted.
  const [referenceAudioClips, setReferenceAudioClips] = useState<(AudioClip | null)[]>([]);
  const [sortBucketId, setSortBucketId] = useState<string | null>(null);
  const [galleryChoiceImageId, setGalleryChoiceImageId] = useState<string | null>(null);
  const [galleryChoiceNote, setGalleryChoiceNote] = useState("");
  const [colourSelections, setColourSelections] = useState<Record<string, "right" | "wrong">>({});
  const [ratingsMatrix, setRatingsMatrix] = useState<Record<string, number>>({});
  const [sacredCowVerdict, setSacredCowVerdict] = useState<"keep" | "flexible" | "kill" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showGap, setShowGap] = useState(false);
  const [depthNudgeShown, setDepthNudgeShown] = useState(false);
  // Fresh voice-note recordings by exercise id, held in memory until the
  // answer is submitted (a blob can't live in the localStorage drafts).
  // `uploadedClips` remembers which have already been uploaded, so a retry
  // after a failed submit doesn't upload the same recording twice.
  const [audioClips, setAudioClips] = useState<Record<string, AudioClip>>({});
  const uploadedClips = useRef(new WeakMap<Blob, AudioNote>());
  // "✓ Saved" / "Halfway there" chip shown briefly after each answer.
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Don't let a pending toast outlive the screen.
  useEffect(
    () => () => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  useEffect(() => {
    const stored = loadAttendee();
    setAttendee(stored);
    if (stored) {
      setProgress(loadProgress(stored.id));
      setAnswers(loadDrafts(stored.id));
      setAcknowledgedPhases(loadAcknowledgedPhases(stored.id));
      // If the facilitator has since deleted this person, start again from the join screen.
      fetch(`/api/attendee-exists?id=${encodeURIComponent(stored.id)}&session=${encodeURIComponent(sessionId)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { exists: true }))
        .then((d: { exists?: boolean }) => {
          if (d.exists === false) forgetAttendee(stored);
        })
        .catch(() => {});
      // Reconcile against what the server actually has. localStorage is
      // just a fast local cache of "what's submitted" - the facilitator's
      // "Reset responses" only clears the DB and has no way to reach into
      // this browser's storage, so without this an attendee who'd already
      // finished (or partly finished) would appear stuck/done forever even
      // after a reset. The server is the real source of truth here.
      supabase
        .from("responses")
        .select("exercise_id, item_key")
        .eq("attendee_id", stored.id)
        .then(({ data, error }) => {
          if (error || !data) return;
          const trueProgress: Progress = {};
          for (const row of data) {
            trueProgress[row.exercise_id] = [...(trueProgress[row.exercise_id] ?? []), row.item_key ?? ""];
          }
          setProgress(trueProgress);
          localStorage.setItem(progressKey(stored.id), JSON.stringify(trueProgress));
        });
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

  // The item just before the current one in flow order. Everything before
  // `currentExercise` is done by definition, so Back is derived from
  // position rather than a session-only history list - that way it still
  // works after a reload or a return visit.
  const previousExercise = useMemo(() => {
    const index = currentExercise
      ? sortedItems.findIndex((i) => i.id === currentExercise.id)
      : sortedItems.length;
    // The nearest earlier item that actually has something to answer.
    for (let i = index - 1; i >= 0; i--) {
      if (!isEmptyExercise(sortedItems[i])) return sortedItems[i];
    }
    return null;
  }, [sortedItems, currentExercise]);

  // Back has somewhere to go if there's an earlier item, or if we're
  // partway through the current one (restart it), or if this is the first
  // item of a phase whose intro can be re-shown.
  const canGoBack =
    !!previousExercise ||
    (currentExercise ? (progress[currentExercise.id]?.length ?? 0) > 0 : false) ||
    (!!currentExercise?.phase && !pendingPhase);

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

  // How far through the current item's phase they are (the current item
  // counts), driving the header's phase-segment fill.
  const phaseFill = useMemo(() => {
    if (!currentExercise?.phase) return 1;
    const inPhase = sortedItems.filter((i) => i.phase === currentExercise.phase);
    const doneInPhase = inPhase.filter((i) => isExerciseDone(i, progress)).length;
    return inPhase.length ? Math.min(1, (doneInPhase + 1) / inPhase.length) : 1;
  }, [sortedItems, currentExercise, progress]);

  function acknowledgePhase() {
    if (!attendee || !pendingPhase) return;
    setStepDirection("forward");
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

  const remainingPairs = useMemo(() => {
    if (!currentExercise || currentExercise.type !== "word_choice") return [];
    const config = currentExercise.config as PairExerciseConfig;
    const submitted = progress[currentExercise.id] ?? [];
    return config.pairs.filter((p) => !submitted.includes(p.id));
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

  const currentSacredCow = useMemo(() => {
    if (!currentExercise || currentExercise.type !== "sacred_cows") return null;
    const config = currentExercise.config as SacredCowsConfig;
    const submitted = progress[currentExercise.id] ?? [];
    return config.items.find((i) => !submitted.includes(i.id)) ?? null;
  }, [currentExercise, progress]);

  // When the screen changes, move keyboard/screen-reader focus to the new
  // step. The Next button that was just pressed lives in the old step and is
  // unmounted with it, which would otherwise drop focus to the top of the
  // page. The container is programmatically focusable only (no tab stop, no
  // outline), and is skipped if something inside it already took focus
  // (e.g. an autofocused answer box).
  const stepRef = useRef<HTMLDivElement | null>(null);
  const firstStepRender = useRef(true);
  const stepKey = pendingPhase ? `phase-${pendingPhase.id}` : currentExercise?.id;
  useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    const el = stepRef.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, [stepKey]);

  useEffect(() => {
    if (currentExercise?.type === "priority_ranking") {
      const config = currentExercise.config as PriorityRankingConfig;
      setRankOrder(shuffled(config.items.map((i) => i.id)));
      setRankPicks([]);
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

  function toggleRankPick(id: string) {
    setRankPicks((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function recordSubmission(exerciseId: string, itemId: string | string[]) {
    const ids = Array.isArray(itemId) ? itemId : [itemId];
    const next: Progress = { ...progress, [exerciseId]: [...(progress[exerciseId] ?? []), ...ids] };
    setStepDirection("forward");
    setProgress(next);
    const finished = sortedItems.find((i) => i.id === exerciseId);
    const position = sortedItems.findIndex((i) => i.id === exerciseId) + 1;
    const halfway =
      finished && isExerciseDone(finished, next) && position === Math.ceil(sortedItems.length / 2) && sortedItems.length >= 6;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text: halfway ? "Saved · Halfway there" : "Saved" });
    toastTimer.current = setTimeout(() => setToast(null), 2000);
    localStorage.setItem(progressKey(attendee!.id), JSON.stringify(next));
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

  // Steps back one screen at a time, in the order the attendee saw them:
  // partway through a multi-part exercise -> restart that exercise; on a
  // phase intro -> the previous phase's last item; on a phase's first item
  // -> that phase's intro; otherwise -> the previous item. Undoing an item
  // just clears its local progress - its earlier answer stays prefilled from
  // drafts, and re-submitting an already-recorded answer is treated as
  // success by submitWithRetry, so nothing is lost or duplicated. A
  // multi-part exercise is restarted from its first part rather than
  // restoring exactly which part they were on.
  function goBack() {
    setStepDirection("back");
    setShowGap(false);
    setDepthNudgeShown(false);
    setSubmitError(null);
    if (!attendee || !currentExercise) return;

    const clearProgress = (exerciseId: string) => {
      const nextProgress = { ...progress };
      delete nextProgress[exerciseId];
      setProgress(nextProgress);
      localStorage.setItem(progressKey(attendee.id), JSON.stringify(nextProgress));
    };

    if (!pendingPhase && (progress[currentExercise.id]?.length ?? 0) > 0) {
      clearProgress(currentExercise.id);
      return;
    }

    const startsPhase =
      !!currentExercise.phase && previousExercise?.phase !== currentExercise.phase;
    if (startsPhase && !pendingPhase) {
      const nextAcknowledged = acknowledgedPhases.filter((p) => p !== currentExercise.phase);
      setAcknowledgedPhases(nextAcknowledged);
      localStorage.setItem(acknowledgedPhasesKey(attendee.id), JSON.stringify(nextAcknowledged));
      return;
    }

    if (previousExercise) clearProgress(previousExercise.id);
  }

  // From the thank-you screen, reopens the very last item.
  function goBackFromEnd() {
    const last = sortedItems[sortedItems.length - 1];
    if (!last || !attendee) return;
    setStepDirection("back");
    const nextProgress = { ...progress };
    delete nextProgress[last.id];
    setProgress(nextProgress);
    localStorage.setItem(progressKey(attendee.id), JSON.stringify(nextProgress));
  }

  // Uploads a recorded voice note to the same bucket as attendee reference
  // images (anon insert only) and returns what's stored in the answer.
  async function uploadVoiceNote(clip: AudioClip, exerciseId: string, attendeeId: string): Promise<AudioNote> {
    const contentType = clip.blob.type.split(";")[0] || "audio/webm";
    const extension = contentType.includes("mp4") ? "m4a" : contentType.includes("ogg") ? "ogg" : "webm";
    const path = `${exerciseId}/${attendeeId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage
      .from(ATTENDEE_REFERENCES_BUCKET)
      .upload(path, clip.blob, { contentType });
    if (error) throw error;
    const { data } = supabase.storage.from(ATTENDEE_REFERENCES_BUCKET).getPublicUrl(path);
    return { url: data.publicUrl, path, seconds: clip.seconds };
  }

  async function handleQuestionSubmit() {
    if (!attendee || !currentExercise) return;
    const q = currentExercise.config as QuestionItemConfig;
    const d = answers[currentExercise.id];
    const clip = q.allowAudio ? audioClips[currentExercise.id] : undefined;
    const hasAudio = Boolean(clip || d?.audio);
    if (!isQuestionComplete(q, d, hasAudio)) {
      setShowGap(true);
      return;
    }
    if (!depthNudgeShown && isWeakTextAnswer(q, d, hasAudio)) {
      setDepthNudgeShown(true);
      return;
    }
    setShowGap(false);
    setSubmitting(true);
    setSubmitError(null);
    try {
      let audio = q.allowAudio ? d?.audio : undefined;
      if (clip) {
        audio = uploadedClips.current.get(clip.blob) ?? (await uploadVoiceNote(clip, currentExercise.id, attendee.id));
        uploadedClips.current.set(clip.blob, audio);
      }
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: serializeQuestionAnswer(q, { ...d, audio }),
      });
      if (clip && audio) {
        // Now saved server-side: keep the note in the draft (so Back still
        // shows it) and drop the in-memory recording.
        setDraft(currentExercise.id, { audio });
        setAudioClips((prev) => {
          const next = { ...prev };
          delete next[currentExercise.id];
          return next;
        });
      }
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
      setDepthNudgeShown(false);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // For a question marked `allowSkip` - bypasses isQuestionComplete
  // entirely rather than submitting an empty answer through the normal
  // path, and records a "(skipped)" marker so the facilitator can tell a
  // real blank answer apart from someone who deliberately passed.
  async function handleQuestionSkip() {
    if (!attendee || !currentExercise) return;
    const q = currentExercise.config as QuestionItemConfig;
    setShowGap(false);
    setDepthNudgeShown(false);
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { kind: q.kind ?? "text", text: "(skipped)" },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
    } catch {
      setSubmitError("Couldn't skip — check your connection and try again.");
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
        payload: {
          pairId: currentPair.id,
          choice: selectedSide,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      recordSubmission(currentExercise.id, currentPair.id);
      setSelectedSide(null);
      setNote("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWordPairsSubmit() {
    if (!attendee || !currentExercise || remainingPairs.length === 0) return;
    if (remainingPairs.some((p) => !pairAnswers[p.id])) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      for (const p of remainingPairs) {
        await submitWithRetry(supabase, "responses", {
          exercise_id: currentExercise.id,
          attendee_id: attendee.id,
          payload: { pairId: p.id, choice: pairAnswers[p.id] },
        });
      }
      // One optional note covers the whole screen. It's saved as its own row with
      // no pairId (so it never counts towards any pair), and read back as a general note.
      if (pairNote.trim()) {
        await submitWithRetry(supabase, "responses", {
          exercise_id: currentExercise.id,
          attendee_id: attendee.id,
          payload: { kind: "note", note: pairNote.trim() },
        });
      }
      recordSubmission(
        currentExercise.id,
        remainingPairs.map((p) => p.id)
      );
      setPairNote("");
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
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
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
      recordSubmission(currentExercise.id, currentImage.id);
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
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
      setMapPlacements({});
      setActiveCompetitorId(null);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRankingSubmit() {
    if (!attendee || !currentExercise || rankOrder.length === 0 || rankPicks.length !== rankOrder.length) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { order: rankPicks },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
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
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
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
    // "Given" mirrors AttendeeReferencesInput's own rule for which slots
    // count: the why (typed or spoken) is the headline answer, but a slot
    // with only a link or only a photo still counts - anything is enough to
    // send.
    const slots = Array.from({ length: (currentExercise.config as AttendeeReferencesConfig).maxReferences })
      .map((_, i) => ({
        file: referenceFiles[i] ?? null,
        rawLink: referenceLinks[i]?.trim() ?? "",
        why: referenceWhys[i]?.trim() ?? "",
        clip: referenceAudioClips[i] ?? null,
      }))
      .filter((r) => r.file || r.rawLink || r.why || r.clip);
    if (slots.length === 0) return;
    // The first box takes a web link or just a name. Anything that parses as a
    // link is saved as one; anything else ("Web Summit") is saved as the name.
    const complete = slots.map((r) => {
      const link = r.rawLink ? normalizeLink(r.rawLink) : null;
      return { ...r, link, name: r.rawLink && !link ? r.rawLink : null };
    });
    setSubmitting(true);
    setSubmitError(null);
    try {
      const references: AttendeeReference[] = [];
      for (const { file, link, name, why, clip } of complete) {
        const audio = clip
          ? uploadedClips.current.get(clip.blob) ?? (await uploadVoiceNote(clip, currentExercise.id, attendee.id))
          : undefined;
        if (clip && audio) uploadedClips.current.set(clip.blob, audio);
        const reference: AttendeeReference = { why: why || (audio ? "(voice note)" : "") };
        if (link) reference.link = link;
        if (name) reference.name = name;
        if (audio) reference.audio = audio;
        if (file) {
          const resized = await resizeImageForUpload(file);
          const path = `${currentExercise.id}/${attendee.id}/${crypto.randomUUID()}.jpg`;
          const { error: uploadError } = await supabase.storage
            .from(ATTENDEE_REFERENCES_BUCKET)
            .upload(path, resized, { contentType: resized.type });
          if (uploadError) throw uploadError;
          const { data: publicUrlData } = supabase.storage.from(ATTENDEE_REFERENCES_BUCKET).getPublicUrl(path);
          reference.url = publicUrlData.publicUrl;
          reference.path = path;
        }
        references.push(reference);
      }
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { references },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
      setReferenceFiles([]);
      setReferenceLinks([]);
      setReferenceWhys([]);
      setReferenceAudioClips([]);
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // Skipping the references question: saved as an empty answer so it counts as
  // done and the facilitator can see it was passed, not missed.
  async function handleReferencesSkip() {
    if (!attendee || !currentExercise) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { references: [], skipped: true },
      });
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
      setReferenceFiles([]);
      setReferenceLinks([]);
      setReferenceWhys([]);
      setReferenceAudioClips([]);
    } catch {
      setSubmitError("Couldn't skip — check your connection and try again.");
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
      recordSubmission(currentExercise.id, currentSortImage.id);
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
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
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
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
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
      recordSubmission(currentExercise.id, currentStage.id);
      setReaction(null);
      setImageNote("");
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSacredCowsSubmit() {
    if (!attendee || !currentExercise || !currentSacredCow || !sacredCowVerdict) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: currentExercise.id,
        attendee_id: attendee.id,
        payload: { itemId: currentSacredCow.id, verdict: sacredCowVerdict },
      });
      recordSubmission(currentExercise.id, currentSacredCow.id);
      setSacredCowVerdict(null);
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
      recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID);
      setRatingsMatrix({});
    } catch {
      setSubmitError("Couldn't submit — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (attendee === undefined) return null;

  const headerTitle = eventName || (clientName ? `${clientName} - ${discoveryName}` : discoveryName);

  if (!attendee) {
    return (
      <WelcomeGate
        title={headerTitle}
        heading="Welcome"
        body={welcomeBody}
        expect={welcomeExpect}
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
          <Panel className="pad-panel flex flex-col items-center gap-3 text-center">
            {nothingYet ? (
              // eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset
              <img src="/brand/emoji/heart-eyes_3.png" alt="" className="bounce-in mb-2 h-40 w-40 object-contain" />
            ) : (
              <CompletionRing>
                {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset */}
                <img src="/brand/emoji/heart-eyes_3.png" alt="" className="bounce-in h-36 w-36 object-contain" />
              </CompletionRing>
            )}
            <h1 className="fade-up font-display text-5xl leading-tight text-brand" style={{ "--d": "250ms" } as React.CSSProperties}>
              {nothingYet ? "Nothing here yet" : "Thank you!"}
            </h1>
            {(nothingYet || completionBody) && (
              <p className="fade-up text-white/70" style={{ "--d": "350ms" } as React.CSSProperties}>
                {nothingYet ? "The facilitator hasn't added anything yet — check back soon." : completionBody}
              </p>
            )}
            {!nothingYet && (
              <button
                type="button"
                onClick={goBackFromEnd}
                className="glass mt-2 rounded-xl px-6 py-3 text-sm font-semibold text-white/85 hover:text-white"
              >
                Back
              </button>
            )}
          </Panel>
        </div>
      </main>
    );
  }

  const isQuestion = currentExercise.type === "question";
  const questionConfig = isQuestion ? (currentExercise.config as QuestionItemConfig) : null;
  const questionDraft = questionConfig ? answers[currentExercise.id] : undefined;
  const questionClip = questionConfig?.allowAudio ? audioClips[currentExercise.id] : undefined;
  const questionHasAudio = Boolean(questionClip || questionDraft?.audio);
  const questionMissing =
    showGap && questionConfig !== null && !isQuestionComplete(questionConfig, questionDraft, questionHasAudio);
  const showDepthNudge =
    depthNudgeShown &&
    questionConfig !== null &&
    isWeakTextAnswer(questionConfig, questionDraft, questionHasAudio);
  const questionReferenceItems = questionConfig
    ? resolveReferenceItems(questionConfig.referenceExerciseId, items)
    : null;

  return (
    <FooterSlotContext.Provider value={footerSlot}>
    <main className="relative isolate min-h-screen overflow-clip bg-ink px-4 py-12 text-white sm:px-6 sm:py-16">
      <HeroGlow />
      <p role="status" aria-live="polite" className="sr-only">
        {pendingPhase
          ? `Phase ${pendingPhase.order} of ${PHASES.length}: ${pendingPhase.label}`
          : `Question ${currentStepNumber} of ${sortedItems.length}`}
      </p>
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4"
      >
        {toast && (
          <span
            key={toast.id}
            className="toast-pop flex items-center gap-2 rounded-xl border border-white/10 bg-panel/95 px-4 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur"
          >
            <svg viewBox="0 0 16 16" className="draw-check h-4 w-4 text-brand" fill="none" aria-hidden="true">
              <path d="M3 8.6l3.1 3.1L13 4.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {toast.text}
          </span>
        )}
      </div>
      <div className="relative z-10 mx-auto max-w-xl">
        <Panel className="pad-panel flex min-h-[75vh] flex-col">
          <DiscoveryHeader
            title={headerTitle}
            current={currentStepNumber}
            total={sortedItems.length}
            currentPhase={currentExercise.phase ? (getPhase(currentExercise.phase) ?? null) : null}
            phaseFill={phaseFill}
          />

          <div
            key={pendingPhase ? `phase-${pendingPhase.id}` : currentExercise.id}
            ref={stepRef}
            tabIndex={-1}
            className={`${stepDirection === "back" ? "step-in-back" : "step-in-forward"} flex flex-1 flex-col items-center justify-center py-8 text-center outline-none`}
          >
            {pendingPhase ? (
              <>
                <PhaseIntro
                  phase={pendingPhase}
                  stats={phaseStats(sortedItems, pendingPhase.id)}
                  completed={
                    pendingPhase.order > 1
                      ? {
                          phaseLabel: PHASES.find((p) => p.order === pendingPhase.order - 1)?.label ?? "Phase",
                          answered: currentStepNumber - 1,
                          total: sortedItems.length,
                        }
                      : undefined
                  }
                />
                <div className="mt-6 w-full">
                  <NavButtons
                    onBack={goBack}
                    backHidden={!previousExercise}
                    onNext={acknowledgePhase}
                    nextLabel="Let's go"
                  />
                </div>
              </>
            ) : isQuestion && questionConfig && (questionConfig.kind === "wall" || questionConfig.kind === "predict" || questionConfig.kind === "personality" || questionConfig.kind === "hold") ? (
              <>
                {questionConfig.kind !== "hold" && (
                  <>
                    <h2 className="headline text-[1.5rem] text-white sm:text-[1.9rem]">{questionConfig.text}</h2>
                    {questionConfig.help && <p className="mt-1 text-sm leading-relaxed text-white/65">{questionConfig.help}</p>}
                    <QuestionExample text={questionConfig.example} />
                  </>
                )}
                <div className={questionConfig.kind === "hold" ? "w-full" : "mt-7 w-full"}>
                  {questionConfig.kind === "wall" ? (
                    <WallInput
                      supabase={supabase}
                      exercise={currentExercise}
                      attendeeId={attendee?.id ?? ""}
                      onDone={() => recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID)}
                      onBack={goBack}
                      backHidden={!canGoBack}
                      isLast={currentStepNumber === sortedItems.length}
                    />
                  ) : questionConfig.kind === "hold" ? (
                    <HoldInput
                      supabase={supabase}
                      exercise={currentExercise}
                      attendeeId={attendee?.id ?? ""}
                      onDone={() => recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID)}
                      onBack={goBack}
                      backHidden={!canGoBack}
                      isLast={currentStepNumber === sortedItems.length}
                    />
                  ) : questionConfig.kind === "personality" ? (
                    <PersonalityInput
                      supabase={supabase}
                      exercise={currentExercise}
                      attendeeId={attendee?.id ?? ""}
                      onDone={() => recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID)}
                      onBack={goBack}
                      backHidden={!canGoBack}
                      isLast={currentStepNumber === sortedItems.length}
                    />
                  ) : (
                    <PredictInput
                      supabase={supabase}
                      exercise={currentExercise}
                      items={items}
                      attendeeId={attendee?.id ?? ""}
                      onDone={() => recordSubmission(currentExercise.id, SINGLE_SUBMISSION_ITEM_ID)}
                      onBack={goBack}
                      backHidden={!canGoBack}
                      isLast={currentStepNumber === sortedItems.length}
                    />
                  )}
                </div>
              </>
            ) : isQuestion && questionConfig ? (
              <>
                <h2 className="headline text-[1.5rem] text-white sm:text-[1.9rem]">
                  {questionConfig.text}
                  {questionMissing && (
                    <span className="ml-2 align-middle text-xs font-semibold uppercase tracking-wide text-brand">
                      needs an answer
                    </span>
                  )}
                </h2>
                {questionConfig.help && <p className="mt-1 text-sm leading-relaxed text-white/65">{questionConfig.help}</p>}
                <QuestionExample text={questionConfig.example} />
                <div
                  className="mt-7 w-full text-left"
                  onKeyDown={(e) => {
                    // Cmd/Ctrl + Enter continues from anywhere in the answer.
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleQuestionSubmit();
                    }
                  }}
                >
                  <QuestionBody
                    q={questionConfig}
                    d={questionDraft}
                    setDraft={(patch) => {
                      setDraft(currentExercise.id, patch);
                    }}
                    setRow={(rowId, value) => setRow(currentExercise.id, rowId, value)}
                    referenceItems={questionReferenceItems}
                    audioClip={questionClip ?? null}
                    onAudioClip={(clip) => setAudioClips((prev) => ({ ...prev, [currentExercise.id]: clip }))}
                    onAudioRemove={() => {
                      setAudioClips((prev) => {
                        const next = { ...prev };
                        delete next[currentExercise.id];
                        return next;
                      });
                      setDraft(currentExercise.id, { audio: undefined });
                    }}
                  />
                  {showDepthNudge && (
                    <Reveal>
                      <p className="mt-2 text-sm text-brand">
                        Short answer — want to add a bit more detail? Tap &ldquo;That&rsquo;s my answer&rdquo; to
                        continue anyway.
                      </p>
                    </Reveal>
                  )}
                </div>
                <div className="mt-6 w-full">
                  <NavButtons
                    onBack={goBack}
                    backHidden={!canGoBack}
                    backDisabled={submitting}
                    onNext={handleQuestionSubmit}
                    nextDisabled={submitting}
                    nextReady={isQuestionComplete(questionConfig, questionDraft, questionHasAudio)}
                    nextLabel={
                      submitting
                        ? "Saving…"
                        : showDepthNudge
                          ? "That's my answer"
                          : currentStepNumber === sortedItems.length
                            ? "Finish"
                            : "Continue"
                    }
                    onSkip={questionConfig.allowSkip ? handleQuestionSkip : undefined}
                    skipDisabled={submitting}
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
                {(() => {
                  const intro = parseIntroText(currentExercise.intro_text);
                  return intro.title ? (
                    <div className="mb-4 flex max-w-md flex-col gap-1.5">
                      <h2 className="headline text-[1.5rem] text-white sm:text-[1.9rem]">{intro.title}</h2>
                      {intro.body && <p className="text-sm text-white/65">{intro.body}</p>}
                    </div>
                  ) : (
                    intro.body && <p className="mb-4 max-w-md text-white/70">{intro.body}</p>
                  );
                })()}
                <ExerciseBody
                  exercise={currentExercise}
                  currentPair={currentPair}
                  selectedSide={selectedSide}
                  onSelectSide={setSelectedSide}
                  note={note}
                  onNoteChange={setNote}
                  onPairSubmit={handlePairSubmit}
                  remainingPairs={remainingPairs}
                  pairAnswers={pairAnswers}
                  onPairAnswer={(id, side) => setPairAnswers((prev) => ({ ...prev, [id]: side }))}
                  onWordPairsSubmit={handleWordPairsSubmit}
                  pairNote={pairNote}
                  onPairNote={setPairNote}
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
                  rankPicks={rankPicks}
                  onToggleRankPick={toggleRankPick}
                  onResetRankPicks={() => setRankPicks([])}
                  onRankingSubmit={handleRankingSubmit}
                  allocations={allocations}
                  onAllocationChange={(itemId, points) =>
                    setAllocations((prev) => ({ ...prev, [itemId]: points }))
                  }
                  onPointAllocationSubmit={handlePointAllocationSubmit}
                  referenceFiles={referenceFiles}
                  referenceLinks={referenceLinks}
                  referenceWhys={referenceWhys}
                  referenceAudioClips={referenceAudioClips}
                  onReferenceLinkChange={(index, value) =>
                    setReferenceLinks((prev) => {
                      const next = [...prev];
                      next[index] = value;
                      return next;
                    })
                  }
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
                  onReferenceAudioClip={(index, clip) =>
                    setReferenceAudioClips((prev) => {
                      const next = [...prev];
                      next[index] = clip;
                      return next;
                    })
                  }
                  onReferenceAudioRemove={(index) =>
                    setReferenceAudioClips((prev) => {
                      const next = [...prev];
                      next[index] = null;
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
                  currentSacredCow={currentSacredCow}
                  sacredCowVerdict={sacredCowVerdict}
                  onSacredCowVerdict={setSacredCowVerdict}
                  onSacredCowsSubmit={handleSacredCowsSubmit}
                  submitting={submitting}
                  submitError={submitError}
                />
                {/* Back-only footer - each of the 6 exercise types embeds its
                    own type-specific submit button inline, so this just adds
                    a consistent way back to the previous item/phase intro. */}
                <div className="mt-6 w-full">
                  <NavButtons
                    onBack={goBack}
                    backHidden={!canGoBack}
                    backDisabled={submitting}
                    actionSlotRef={setFooterSlot}
                    onSkip={
                      currentExercise.type === "attendee_references" &&
                      (currentExercise.config as AttendeeReferencesConfig).allowSkip
                        ? handleReferencesSkip
                        : undefined
                    }
                    skipDisabled={submitting}
                  />
                </div>
              </>
            )}
          </div>
        </Panel>
      </div>
    </main>
    </FooterSlotContext.Provider>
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
  remainingPairs,
  pairAnswers,
  onPairAnswer,
  onWordPairsSubmit,
  pairNote,
  onPairNote,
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
  rankPicks,
  onToggleRankPick,
  onResetRankPicks,
  onRankingSubmit,
  allocations,
  onAllocationChange,
  onPointAllocationSubmit,
  referenceFiles,
  referenceLinks,
  referenceWhys,
  referenceAudioClips,
  onReferenceFileChange,
  onReferenceWhyChange,
  onReferenceLinkChange,
  onReferenceAudioClip,
  onReferenceAudioRemove,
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
  currentSacredCow,
  sacredCowVerdict,
  onSacredCowVerdict,
  onSacredCowsSubmit,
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
  remainingPairs: Pair[];
  pairAnswers: Record<string, "left" | "right">;
  onPairAnswer: (pairId: string, side: "left" | "right") => void;
  onWordPairsSubmit: () => void;
  pairNote: string;
  onPairNote: (v: string) => void;
  keepText: string;
  cutText: string;
  onKeepChange: (v: string) => void;
  onCutChange: (v: string) => void;
  onKeepCutSubmit: () => void;
  currentImage: { id: string; url: string; label?: string; mediaType?: "image" | "video" } | null;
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
  rankPicks: string[];
  onToggleRankPick: (id: string) => void;
  onResetRankPicks: () => void;
  onRankingSubmit: () => void;
  allocations: Record<string, number>;
  onAllocationChange: (itemId: string, points: number) => void;
  onPointAllocationSubmit: () => void;
  referenceFiles: (File | null)[];
  referenceLinks: string[];
  referenceWhys: string[];
  referenceAudioClips: (AudioClip | null)[];
  onReferenceLinkChange: (index: number, value: string) => void;
  onReferenceFileChange: (index: number, file: File | null) => void;
  onReferenceWhyChange: (index: number, value: string) => void;
  onReferenceAudioClip: (index: number, clip: AudioClip) => void;
  onReferenceAudioRemove: (index: number) => void;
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
  currentSacredCow: { id: string; label: string } | null;
  sacredCowVerdict: "keep" | "flexible" | "kill" | null;
  onSacredCowVerdict: (v: "keep" | "flexible" | "kill") => void;
  onSacredCowsSubmit: () => void;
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
    const config = exercise.config as VisualReactionConfig;
    return (
      <VisualReactionInput
        imageUrl={currentImage.url}
        mediaType={currentImage.mediaType}
        label={currentImage.label}
        position={config.images.findIndex((img) => img.id === currentImage.id) + 1}
        total={config.images.length}
        nextImageUrl={
          config.images[config.images.findIndex((img) => img.id === currentImage.id) + 1]?.url
        }
        upLabel={config.upLabel || undefined}
        downLabel={config.downLabel || undefined}
        instruction={config.instruction || undefined}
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

    // Dragging a name (or an existing dot) onto the map.
    function handlePlace(id: string, x: number, y: number) {
      setMapPlacements((prev) => ({ ...prev, [id]: { x, y } }));
      if (activeCompetitorId === id) {
        const nextUnplaced = config.competitors.find((c) => c.id !== id && !mapPlacements[c.id]);
        setActiveCompetitorId(nextUnplaced ? nextUnplaced.id : null);
      }
    }

    return (
      <PerceptualMapGrid
        config={config}
        placements={mapPlacements}
        activeCompetitorId={activeCompetitorId}
        onGridClick={handleGridClick}
        onPlace={handlePlace}
        onSelectCompetitor={onSelectCompetitor}
        onSubmit={onMapSubmit}
        submitting={submitting}
        submitError={submitError}
        hint={parseIntroText(exercise.intro_text).hint}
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
        picks={rankPicks}
        onToggle={onToggleRankPick}
        onReset={onResetRankPicks}
        onSubmit={onRankingSubmit}
        submitting={submitting}
        submitError={submitError}
        hint={parseIntroText(exercise.intro_text).hint}
      />
    );
  }

  if (exercise.type === "point_allocation") {
    const config = exercise.config as PointAllocationConfig;
    if (config.display === "scorecard") {
      return (
        <ScorecardInput
          items={config.items}
          totalPoints={config.totalPoints}
          allocations={allocations}
          onChange={onAllocationChange}
          onSubmit={onPointAllocationSubmit}
          submitting={submitting}
          submitError={submitError}
          name={config.cardTitle || "Scorecard"}
          edition={config.cardSubtitle}
        />
      );
    }
    const seats = config.display === "seats" ? seatLayout(config.totalPoints) : null;
    if (seats) {
      return (
        <SeatsInput
          items={config.items}
          totalPoints={config.totalPoints}
          layout={seats}
          allocations={allocations}
          onChange={onAllocationChange}
          onSubmit={onPointAllocationSubmit}
          submitting={submitting}
          submitError={submitError}
          hint={parseIntroText(exercise.intro_text).hint}
        />
      );
    }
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
        links={referenceLinks}
        whys={referenceWhys}
        audioClips={referenceAudioClips}
        onFileChange={onReferenceFileChange}
        onLinkChange={onReferenceLinkChange}
        onWhyChange={onReferenceWhyChange}
        onAudioClip={onReferenceAudioClip}
        onAudioRemove={onReferenceAudioRemove}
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
        buckets={config.buckets ?? []}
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
        images={config.images ?? []}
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
        swatches={config.swatches ?? []}
        selections={colourSelections}
        onToggle={onToggleColour}
        onSubmit={onColourReactionSubmit}
        submitting={submitting}
        submitError={submitError}
        hint={parseIntroText(exercise.intro_text).hint}
      />
    );
  }

  if (exercise.type === "journey_stage_reaction" && currentStage) {
    const stageConfig = exercise.config as StageReactionConfig;
    return (
      <StageReactionInput
        label={currentStage.label}
        position={stageConfig.stages.findIndex((s) => s.id === currentStage.id) + 1}
        total={stageConfig.stages.length}
        upLabel={stageConfig.upLabel || undefined}
        downLabel={stageConfig.downLabel || undefined}
        instruction={stageConfig.instruction || undefined}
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

  if (exercise.type === "sacred_cows" && currentSacredCow) {
    return (
      <SacredCowsInput
        label={currentSacredCow.label}
        position={
          (exercise.config as SacredCowsConfig).items.findIndex((i) => i.id === currentSacredCow.id) + 1
        }
        total={(exercise.config as SacredCowsConfig).items.length}
        verdict={sacredCowVerdict}
        onVerdict={onSacredCowVerdict}
        onSubmit={onSacredCowsSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "competitive_rating_matrix") {
    const config = exercise.config as CompetitiveRatingMatrixConfig;
    return (
      <CompetitiveRatingMatrixInput
        competitors={config.competitors ?? []}
        traits={config.traits ?? []}
        ratings={ratingsMatrix}
        onRate={onRateMatrixCell}
        onSubmit={onRatingMatrixSubmit}
        submitting={submitting}
        submitError={submitError}
      />
    );
  }

  if (exercise.type === "word_choice" && currentPair) {
    return (
      <WordPairsInput
        pairs={remainingPairs}
        answers={pairAnswers}
        onAnswer={onPairAnswer}
        note={pairNote}
        onNoteChange={onPairNote}
        onSubmit={onWordPairsSubmit}
        submitting={submitting}
        submitError={submitError}
        hint={parseIntroText(exercise.intro_text).hint}
      />
    );
  }

  if (currentPair) {
    const pairs = (exercise.config as PairExerciseConfig).pairs;
    const isWordChoice = exercise.type === "word_choice";
    return (
      <PairChoiceInput
        pair={currentPair}
        position={pairs.findIndex((p) => p.id === currentPair.id) + 1}
        total={pairs.length}
        progressLabel={isWordChoice ? "Word pair" : "Pair"}
        instruction={
          isWordChoice ? "Tap the word you lean towards." : "Tap the side you lean towards."
        }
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

  // Should be unreachable - every real exercise type is handled above.
  // Rendered instead of `null` so a data shape this component doesn't
  // recognize (e.g. a still-corrupted exercise from before a config bug
  // fix) shows attendees something they can act on - Back still works -
  // rather than a silent blank panel with no visible way forward.
  return (
    <p className="max-w-md text-center text-white/60">
      This item couldn&apos;t load. Try Back, or let the organiser know.
    </p>
  );
}
