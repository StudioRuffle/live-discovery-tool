"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import Link from "next/link";
import { useState } from "react";
import { PHASES, type Phase } from "@/lib/phases";
import {
  createDiscovery,
  createKeepCutExercise,
  createVisualReactionExercise,
  deleteDiscoveryAction,
  renameDiscovery,
  reorderExercise,
  setExerciseReveal,
  updateExercisePhase,
} from "../../actions";
import { createQuestionItem, updateQuestionItem } from "./question-item-actions";
import { DeleteExerciseButton } from "./delete-exercise-button";
import { CopyEmailButton } from "./copy-email-button";
import { AddFacilitatorItems, FacilitatorOnlyRow } from "./facilitator-only-rows";
import { DragHandle, usePhaseDrop, useRowDrag } from "./drag-reorder";
import { setShownInPresent } from "./present-actions";
import { hiddenFromPresent, isFacilitatorOnly, isHoldItem, isPresentSettings } from "@/lib/facilitator-only";
import { PairExerciseForm } from "./pair-exercise-form";
import { PerceptualMapForm } from "./perceptual-map-form";
import { PriorityRankingForm } from "./priority-ranking-form";
import { PointAllocationForm } from "./point-allocation-form";
import { AttendeeReferencesForm } from "./attendee-references-form";
import { GallerySortForm } from "./gallery-sort-form";
import { GalleryChoiceForm } from "./gallery-choice-form";
import { ColourReactionForm } from "./colour-reaction-form";
import { JourneyStageReactionForm } from "./journey-stage-reaction-form";
import { CompetitiveRatingMatrixForm } from "./competitive-rating-matrix-form";
import { SacredCowsForm } from "./sacred-cows-form";
import { IntroOnlyEditForm } from "./intro-only-edit-form";
import { VisualReactionEditForm } from "./visual-reaction-edit-form";
import { IntroTextField } from "./intro-text-field";
import { KIND_OPTIONS, QuestionFields } from "./question-fields";
import { ImageManager } from "./exercises/[exerciseId]/image-manager";
import { BuildTemplateButtons } from "./build-template-buttons";
import {
  isGalleryChoiceType,
  isGallerySortType,
  isPairExerciseType,
  type AttendeeReferencesConfig,
  type ColourReactionConfig,
  type CompetitiveRatingMatrixConfig,
  type Delivery,
  type Discovery,
  type Exercise,
  type ExerciseType,
  type GalleryChoiceConfig,
  type GallerySortConfig,
  type PairExerciseConfig,
  type PerceptualMapConfig,
  type PhaseId,
  type PointAllocationConfig,
  type PriorityRankingConfig,
  type QuestionItemConfig,
  type QuestionnaireQuestionKind,
  type SacredCowsConfig,
  type StageReactionConfig,
  type VisualReactionConfig,
} from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

const EXERCISE_TYPE_OPTIONS: { value: ExerciseType; label: string }[] = [
  { value: "values_tension", label: "Values in Tension — word pairs" },
  { value: "word_choice", label: "Word Choice — descriptive words" },
  { value: "keep_cut", label: "Keep or Cut" },
  { value: "visual_reaction", label: "Visual Reaction" },
  { value: "perceptual_map", label: "Perceptual Map" },
  { value: "priority_ranking", label: "Priority Ranking" },
  { value: "point_allocation", label: "Point Allocation" },
  { value: "attendee_references", label: "Attendee-Sourced References" },
  { value: "moodboard_sort", label: "Moodboard Sort" },
  { value: "dos_and_donts", label: "Do's and Don'ts" },
  { value: "colour_reaction", label: "Colour Reaction" },
  { value: "word_to_image_bridge", label: "Word-to-Image Bridge" },
  { value: "typography_pairing", label: "Typography Pairing" },
  { value: "journey_stage_reaction", label: "Journey-Stage Reaction" },
  { value: "competitive_rating_matrix", label: "Competitive Rating Matrix" },
  { value: "sacred_cows", label: "Sacred Cows" },
];

type ItemType = QuestionnaireQuestionKind | ExerciseType;

const cardClass = "flex flex-col gap-4 rounded-2xl glass-still p-5";
const nestedCardClass = "flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4";
const primaryButtonClass =
  "self-start rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50";
const secondaryButtonClass =
  "self-start rounded-xl glass px-4 py-2 text-sm font-semibold text-white";

function isQuestionKind(value: string): value is QuestionnaireQuestionKind {
  return KIND_OPTIONS.some((k) => k.value === value);
}

function itemLabel(item: Exercise): string {
  if (item.type === "question") {
    const label = KIND_OPTIONS.find((k) => k.value === ((item.config as QuestionItemConfig).kind ?? "text"))?.label;
    return label ?? ((item.config as QuestionItemConfig).kind === "personality" ? "Personality profile" : (item.config as QuestionItemConfig).kind === "hold" ? "Hold screen" : "Question");
  }
  return EXERCISE_TYPE_OPTIONS.find((t) => t.value === item.type)?.label?.split(" — ")[0] ?? item.type;
}

function itemPreview(item: Exercise): string {
  if (item.type === "question") return (item.config as QuestionItemConfig).text;
  return item.type.replace(/_/g, " ");
}

// Replaces the old flat, per-item-delivery builder (0008_unify_items.sql)
// with one card per named discovery (0009_discoveries.sql) - each
// discovery is fixed to one delivery mode at creation and has its own
// phase-organized item list and its own shareable link, so a session can
// hold e.g. one remote discovery for one group and a live workshop
// discovery for another, instead of a single async/live split.
export function SessionBuilder({
  sessionId,
  siteUrl,
  discoveries,
  items,
  isOpen,
  momentSources = [],
}: {
  sessionId: string;
  siteUrl: string;
  discoveries: Discovery[];
  items: Exercise[];
  isOpen: boolean;
  momentSources?: { id: string; label: string }[];
}) {
  const sorted = [...discoveries].sort((a, b) => a.position - b.position);

  return (
    <div className="flex flex-col gap-6">
      {sorted.map((discovery) => (
        <DiscoveryCard
          key={discovery.id}
          sessionId={sessionId}
          siteUrl={siteUrl}
          discovery={discovery}
          items={items.filter((i) => i.discovery_id === discovery.id)}
          isOpen={isOpen}
          momentSources={momentSources}
        />
      ))}
      {!isOpen && sorted.length === 0 && (
        <p className="text-white/50">No discoveries in this session.</p>
      )}
      {isOpen && (
        <div className="flex flex-wrap items-start gap-3">
          <AddDiscoveryForm sessionId={sessionId} nextNumber={sorted.length + 1} />
          <BuildTemplateButtons sessionId={sessionId} />
        </div>
      )}
    </div>
  );
}

function DiscoveryCard({
  sessionId,
  siteUrl,
  discovery,
  items: allDiscoveryItems,
  isOpen,
  momentSources,
}: {
  sessionId: string;
  siteUrl: string;
  discovery: Discovery;
  items: Exercise[];
  isOpen: boolean;
  momentSources: { id: string; label: string }[];
}) {
  // The "opening moments" item is facilitator-only, so it gets its own block
  // above the phases rather than a row inside one.
  const items = allDiscoveryItems.filter((i) => !isPresentSettings(i));
  const hiddenIds = hiddenFromPresent(allDiscoveryItems);
  const [name, setName] = useState(discovery.name);
  const [savingName, setSavingName] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const unassigned = items.filter((i) => !i.phase);
  const url = `${siteUrl}/discovery/${discovery.id}`;

  async function handleRename(value: string) {
    const trimmed = value.trim();
    if (!trimmed || trimmed === discovery.name) {
      setName(discovery.name);
      return;
    }
    setSavingName(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("discovery_id", discovery.id);
    formData.set("name", trimmed);
    try {
      await renameDiscovery(formData);
    } finally {
      setSavingName(false);
    }
  }

  async function handleDelete() {
    if (
      !confirm(
        `Move "${discovery.name}" to the Trash? You can restore it from the Trash for 24 hours, then it's deleted for good.`
      )
    ) {
      return;
    }
    setDeleting(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("discovery_id", discovery.id);
    try {
      await deleteDiscoveryAction(formData);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {isOpen ? (
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={(e) => handleRename(e.target.value)}
              disabled={savingName}
              className="min-w-0 rounded-lg border border-transparent bg-transparent px-1 headline text-2xl outline-none focus:border-line focus:bg-white/[0.04]"
            />
          ) : (
            <h2 className="headline text-2xl">{discovery.name}</h2>
          )}
          <span className="glass-still shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium uppercase tracking-wide text-white/60">
            {discovery.delivery === "async" ? "Async" : "Live"}
          </span>
        </div>
        {isOpen && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="text-sm text-white/40 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40"
          >
            {deleting ? "Deleting…" : "Delete discovery"}
          </button>
        )}
      </div>

      {isOpen && (
        <div className="flex items-center justify-between gap-4 rounded-xl glass-still px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white/70">
              {discovery.delivery === "async"
                ? "Sent ahead of time — answered any time, no PIN needed"
                : "Run live in the room — no PIN needed"}
            </p>
            <p className="truncate text-sm text-white/50">{url}</p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <CopyEmailButton
              url={url}
              kind={discovery.delivery === "async" ? "questionnaire" : "join"}
              alt={discovery.name}
            />
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-brand hover:underline"
            >
              Open &#8599;
            </a>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {PHASES.map((phase) => (
          <PhaseSection
            key={phase.id}
            sessionId={sessionId}
            discoveryId={discovery.id}
            phase={phase}
            items={items.filter((i) => i.phase === phase.id)}
            allItems={items}
            isOpen={isOpen}
            live={discovery.delivery === "live"}
            hiddenIds={hiddenIds}
            sources={momentSources}
          />
        ))}
        {unassigned.length > 0 && (
          <section className={nestedCardClass}>
            <h3 className="headline text-lg">Unassigned</h3>
            <ul className="flex flex-col gap-2">
              {unassigned.map((item, i) => (
                <ItemRow
                  key={item.id}
                  sessionId={sessionId}
                  discoveryId={discovery.id}
                  item={item}
                  allItems={items}
                  isFirst={i === 0}
                  isLast={i === unassigned.length - 1}
                  isOpen={isOpen}
                  live={discovery.delivery === "live"}
                  hiddenIds={hiddenIds}
                  sources={momentSources}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}

function AddDiscoveryForm({ sessionId, nextNumber }: { sessionId: string; nextNumber: number }) {
  const [open, setOpen] = useState(false);
  const [delivery, setDelivery] = useState<Delivery>("async");

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={secondaryButtonClass}>
        + Add discovery
      </button>
    );
  }

  return (
    <form
      action={async (formData) => {
        await createDiscovery(formData);
        setOpen(false);
      }}
      className={cardClass}
    >
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="delivery" value={delivery} />
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Name</span>
        <input
          type="text"
          name="name"
          required
          defaultValue={`Discovery ${nextNumber}`}
          className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Delivery</span>
        <div className="flex overflow-hidden self-start rounded-xl border border-line text-sm font-semibold">
          <button
            type="button"
            onClick={() => setDelivery("async")}
            className={`px-3 py-1.5 transition ${delivery === "async" ? "glass-btn" : "text-white/60 hover:text-white/85"}`}
          >
            Async — their own time
          </button>
          <button
            type="button"
            onClick={() => setDelivery("live")}
            className={`px-3 py-1.5 transition ${delivery === "live" ? "glass-btn" : "text-white/60 hover:text-white/85"}`}
          >
            Live — in the room
          </button>
        </div>
      </label>
      <div className="flex gap-2">
        <SubmitButton className={`group ${primaryButtonClass}`}><span className="inline-flex items-center gap-3">Add discovery<ArrowIcon direction="right" /></span></SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function PhaseSection({
  sessionId,
  discoveryId,
  phase,
  items,
  allItems,
  isOpen,
  live,
  hiddenIds,
  sources,
}: {
  sessionId: string;
  discoveryId: string;
  phase: Phase;
  items: Exercise[];
  allItems: Exercise[];
  isOpen: boolean;
  live: boolean;
  hiddenIds: Set<string>;
  sources: { id: string; label: string }[];
}) {
  const [adding, setAdding] = useState(false);
  const drop = usePhaseDrop({ discoveryId, phase: phase.id, enabled: isOpen });

  if (!isOpen && items.length === 0) return null;

  return (
    <section {...drop.props} className={`${nestedCardClass} ${drop.over ? "ring-2 ring-brand/60" : ""}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="headline text-lg">
          Phase {phase.order} · {phase.label}
        </h3>
        <span className="text-xs tabular-nums text-white/40">
          {items.length} item{items.length === 1 ? "" : "s"}
        </span>
      </div>

      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item, i) => (
            <ItemRow
              key={item.id}
              sessionId={sessionId}
              discoveryId={discoveryId}
              item={item}
              allItems={allItems}
              isFirst={i === 0}
              isLast={i === items.length - 1}
              isOpen={isOpen}
              live={live}
              hiddenIds={hiddenIds}
              sources={sources}
            />
          ))}
        </ul>
      )}

      {isOpen &&
        (adding ? (
          <ItemAdder
            discoveryId={discoveryId}
            phase={phase}
            items={items}
            allItems={allItems}
            onDone={() => setAdding(false)}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={secondaryButtonClass}>
            + Add item
          </button>
        ))}
      {isOpen && live && !adding && <AddFacilitatorItems discoveryId={discoveryId} phase={phase} sources={sources} />}
    </section>
  );
}

function ItemRow({
  sessionId,
  discoveryId,
  item,
  allItems,
  isFirst,
  isLast,
  isOpen,
  live,
  hiddenIds,
  sources,
}: {
  sessionId: string;
  discoveryId: string;
  item: Exercise;
  allItems: Exercise[];
  isFirst: boolean;
  isLast: boolean;
  isOpen: boolean;
  live: boolean;
  hiddenIds: Set<string>;
  sources: { id: string; label: string }[];
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Optimistic while the save lands; the server value takes over after revalidation.
  const [shownOverride, setShownOverride] = useState<boolean | null>(null);
  const shownInPresent = shownOverride ?? !hiddenIds.has(item.id);
  const dnd = useRowDrag({ itemId: item.id, discoveryId, phase: item.phase ?? null, enabled: isOpen && !editing });
  const isHold = isHoldItem(item);
  const [releasedOverride, setReleasedOverride] = useState<boolean | null>(null);
  const released = releasedOverride ?? item.reveal_state === "revealed";

  async function toggleRelease() {
    const next = !released;
    setReleasedOverride(next);
    setBusy(true);
    try {
      await setExerciseReveal(item.id, next);
    } catch {
      setReleasedOverride(!next);
    } finally {
      setBusy(false);
    }
  }

  async function toggleShown() {
    const next = !shownInPresent;
    setShownOverride(next);
    try {
      await setShownInPresent(discoveryId, item.id, next);
    } finally {
      setShownOverride(null);
    }
  }
  const isQuestion = item.type === "question";
  const isGalleryBased =
    item.type === "visual_reaction" ||
    item.type === "moodboard_sort" ||
    item.type === "dos_and_donts" ||
    item.type === "word_to_image_bridge" ||
    item.type === "typography_pairing";
  const imageCount = isGalleryBased
    ? ((item.config as { images?: unknown[] })?.images?.length ?? 0)
    : 0;

  async function move(direction: -1 | 1) {
    setBusy(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("discovery_id", discoveryId);
    formData.set("exercise_id", item.id);
    formData.set("direction", String(direction));
    try {
      await reorderExercise(formData);
    } finally {
      setBusy(false);
    }
  }

  async function movePhase(phase: PhaseId | "") {
    setBusy(true);
    const formData = new FormData();
    formData.set("exercise_id", item.id);
    formData.set("phase", phase);
    try {
      await updateExercisePhase(formData);
    } finally {
      setBusy(false);
    }
  }

  if (isFacilitatorOnly(item)) {
    return (
      <FacilitatorOnlyRow
        sessionId={sessionId}
        discoveryId={discoveryId}
        item={item}
        sources={sources}
        isFirst={isFirst}
        isLast={isLast}
        isOpen={isOpen}
      />
    );
  }

  if (editing && isQuestion) {
    const config = item.config as QuestionItemConfig;
    return (
      <li className="rounded-xl glass-still p-4">
        <form
          action={async (formData) => {
            await updateQuestionItem(formData);
            setEditing(false);
          }}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="session_id" value={sessionId} />
          <input type="hidden" name="exercise_id" value={item.id} />
          <span className="text-xs font-semibold uppercase tracking-wide text-white/40">
            {itemLabel(item)} · can&apos;t be changed — delete and re-add to change type
          </span>
          <textarea
            name="text"
            required
            defaultValue={config.text}
            rows={2}
            className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
          />
          <input
            type="text"
            name="help"
            placeholder="Helper text (optional)"
            defaultValue={config.help}
            className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
          />
          <textarea
            name="example"
            rows={2}
            placeholder={'Example answer (optional), shown as a quoted "For example" block'}
            defaultValue={config.example}
            className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
          />
          <QuestionFields kind={config.kind ?? "text"} defaults={config} allItems={allItems} currentItemId={item.id} poolSources={sources} />
          <div className="flex gap-2">
            <SubmitButton className={`group ${primaryButtonClass}`}><span className="inline-flex items-center gap-3">Save<ArrowIcon direction="right" /></span></SubmitButton>
            <button type="button" onClick={() => setEditing(false)} className={secondaryButtonClass}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  if (editing && !isQuestion) {
    // `phase` isn't read by any update*Exercise action - editing an item's
    // content never touches its phase. Moving between phases is its own
    // separate control (the phase <select> below, calling
    // updateExercisePhase), not part of this edit form. So this fallback
    // value is only ever wired into a create-mode hidden input that these
    // forms skip while `exerciseId` is set - it's never actually submitted.
    const phase = item.phase ?? "north_star";
    const introText = item.intro_text;
    const onDone = () => setEditing(false);
    let form: React.ReactNode = null;

    if (isPairExerciseType(item.type)) {
      const config = item.config as PairExerciseConfig;
      form = (
        <PairExerciseForm
          discoveryId={discoveryId}
          type={item.type}
          phase={phase}
          title={itemLabel(item)}
          leftPlaceholder="Left"
          rightPlaceholder="Right"
          exerciseId={item.id}
          defaultPairs={config.pairs}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "keep_cut") {
      form = (
        <IntroOnlyEditForm
          exerciseId={item.id}
          defaultIntroText={introText}
          helperText={`No other setup needed — attendees answer "one thing you couldn't lose" and "one thing that needs to go".`}
          onDone={onDone}
        />
      );
    } else if (item.type === "visual_reaction") {
      form = (
        <VisualReactionEditForm
          exerciseId={item.id}
          defaultIntroText={introText}
          config={item.config as VisualReactionConfig}
          onDone={onDone}
        />
      );
    } else if (item.type === "perceptual_map") {
      form = (
        <PerceptualMapForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultConfig={item.config as PerceptualMapConfig}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "priority_ranking") {
      form = (
        <PriorityRankingForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultItems={(item.config as PriorityRankingConfig).items}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "point_allocation") {
      const config = item.config as PointAllocationConfig;
      form = (
        <PointAllocationForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultItems={config.items}
          defaultTotalPoints={config.totalPoints}
          defaultScorecard={config.display === "scorecard"}
          defaultSeats={config.display === "seats"}
          defaultCardTitle={config.cardTitle}
          defaultCardSubtitle={config.cardSubtitle}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "attendee_references") {
      form = (
        <AttendeeReferencesForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultMaxReferences={(item.config as AttendeeReferencesConfig).maxReferences}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (isGallerySortType(item.type)) {
      const config = item.config as GallerySortConfig;
      form = (
        <GallerySortForm
          discoveryId={discoveryId}
          type={item.type}
          phase={phase}
          title={itemLabel(item)}
          defaultBuckets={config.buckets.map((b) => b.label)}
          items={[]}
          exerciseId={item.id}
          defaultExistingBuckets={config.buckets}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "colour_reaction") {
      form = (
        <ColourReactionForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultSwatches={(item.config as ColourReactionConfig).swatches}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (isGalleryChoiceType(item.type)) {
      form = (
        <GalleryChoiceForm
          discoveryId={discoveryId}
          type={item.type}
          phase={phase}
          title={itemLabel(item)}
          showPrompt={item.type === "word_to_image_bridge"}
          items={[]}
          exerciseId={item.id}
          defaultPrompt={(item.config as GalleryChoiceConfig).prompt}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "journey_stage_reaction") {
      form = (
        <JourneyStageReactionForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultStages={(item.config as StageReactionConfig).stages}
          defaultWording={item.config as StageReactionConfig}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "competitive_rating_matrix") {
      const config = item.config as CompetitiveRatingMatrixConfig;
      form = (
        <CompetitiveRatingMatrixForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultCompetitors={config.competitors}
          defaultTraits={config.traits}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    } else if (item.type === "sacred_cows") {
      form = (
        <SacredCowsForm
          discoveryId={discoveryId}
          phase={phase}
          exerciseId={item.id}
          defaultItems={(item.config as SacredCowsConfig).items}
          defaultIntroText={introText}
          onDone={onDone}
        />
      );
    }

    return <li className="rounded-xl glass-still p-4">{form}</li>;
  }

  return (
    <li {...dnd.rowProps} className={`relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl glass-still py-3 pl-10 pr-4 transition-opacity ${dnd.indicator} ${dnd.dragging ? "opacity-40" : ""}`}>
      {isOpen && <DragHandle handleProps={dnd.handleProps} />}
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-white/40">{itemLabel(item)}</p>
        <p className="truncate text-sm capitalize text-white/90">{itemPreview(item)}</p>
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        {isGalleryBased && isOpen && (
          // Always there for an image exercise: the first upload, and every later
          // add, caption, reorder or remove, all happen on this page.
          <Link
            href={`/facilitator/sessions/${sessionId}/exercises/${item.id}`}
            className={`rounded-xl px-3 py-1 text-xs font-medium ${imageCount === 0 ? "glass-btn" : "glass text-white"}`}
          >
            {imageCount === 0 ? "Upload images" : `Manage images (${imageCount})`} &rarr;
          </Link>
        )}
        {!isQuestion && (
          <Link
            href={`/facilitator/sessions/${sessionId}/exercises/${item.id}`}
            className="text-sm font-semibold text-brand hover:underline"
          >
            {isOpen ? "Run / view results" : "View results"} &rarr;
          </Link>
        )}
        {isQuestion && (
          <Link
            href={`/facilitator/sessions/${sessionId}/exercises/${item.id}`}
            className="text-sm font-semibold text-brand hover:underline"
          >
            View answers &rarr;
          </Link>
        )}
        {isOpen && (
          <>
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={busy || isFirst}
              aria-label="Move up"
              className="px-1.5 py-1 text-white/50 hover:text-brand disabled:opacity-20"
            >
              ▲
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={busy || isLast}
              aria-label="Move down"
              className="px-1.5 py-1 text-white/50 hover:text-brand disabled:opacity-20"
            >
              ▼
            </button>
            <select
              value={item.phase ?? ""}
              onChange={(e) => movePhase(e.target.value as PhaseId | "")}
              disabled={busy}
              aria-label="Move to phase"
              className="rounded-lg glass-field px-2 py-1 text-xs text-white/70 outline-none disabled:opacity-40"
            >
              <option value="">Unassigned</option>
              {PHASES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setEditing(true)}
              disabled={busy}
              className="px-2 py-1 text-sm font-semibold text-brand hover:underline disabled:opacity-40"
            >
              Edit
            </button>
            <DeleteExerciseButton sessionId={sessionId} exerciseId={item.id} />
          </>
        )}
        {live && isOpen && isHold && (
          <button
            type="button"
            onClick={toggleRelease}
            disabled={busy}
            title="Phones wait here until you reveal the answers to the question before it (or Present moves past it). Use this to release or hold them by hand."
            className={`ml-auto rounded-xl px-3 py-1 text-xs font-medium disabled:opacity-40 ${released ? "glass text-white/80" : "glass-btn"}`}
          >
            {released ? "Released. Hold again" : "Release phones now"}
          </button>
        )}
        {live && isOpen && !isHold && (
          <button
            type="button"
            role="switch"
            aria-checked={shownInPresent}
            onClick={toggleShown}
            title="Show this item's answers in the Present deck"
            className="ml-auto flex items-center gap-2 py-1 text-xs text-white/60 hover:text-white"
          >
            <span className={`h-5 w-9 shrink-0 rounded-lg border-2 p-0.5 transition ${shownInPresent ? "border-ink bg-brand" : "border-white/25 bg-white/5"}`}>
              <span className={`block h-3 w-3 rounded-md bg-white transition-transform ${shownInPresent ? "translate-x-4" : ""}`} />
            </span>
            In Present
          </button>
        )}
      </div>
    </li>
  );
}

function ItemAdder({
  discoveryId,
  phase,
  items,
  allItems,
  onDone,
}: {
  discoveryId: string;
  phase: Phase;
  items: Exercise[];
  allItems: Exercise[];
  onDone: () => void;
}) {
  const [type, setType] = useState<ItemType | "">("");
  const isQuestion = type !== "" && isQuestionKind(type);
  // Set once the visual_reaction exercise row exists, so its image manager
  // can be shown inline right here instead of sending the facilitator to a
  // separate results page - `items` (revalidated after every upload/label
  // edit) is how its growing image list flows back into this view.
  const [createdVisualReactionId, setCreatedVisualReactionId] = useState<string | null>(null);
  const createdVisualReaction = items.find((i) => i.id === createdVisualReactionId);

  return (
    <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Select type</span>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as ItemType | "")}
          className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">Choose…</option>
          <optgroup label="Questions">
            {KIND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Exercises">
            {EXERCISE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </optgroup>
        </select>
      </label>

      {isQuestion && (
        <form
          action={async (formData) => {
            await createQuestionItem(formData);
            onDone();
          }}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="discovery_id" value={discoveryId} />
          <input type="hidden" name="phase" value={phase.id} />
          <input type="hidden" name="kind" value={type} />
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Question</span>
            <textarea
              name="text"
              required
              rows={2}
              className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
            />
          </label>
          <input
            type="text"
            name="help"
            placeholder="Helper text (optional)"
            className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
          />
          <textarea
            name="example"
            rows={2}
            placeholder={'Example answer (optional), shown as a quoted "For example" block'}
            className="w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
          />
          <QuestionFields kind={type} allItems={allItems} />
          <div className="flex gap-2">
            <SubmitButton className={`group ${primaryButtonClass}`}><span className="inline-flex items-center gap-3">Add question<ArrowIcon direction="right" /></span></SubmitButton>
            <button type="button" onClick={onDone} className={secondaryButtonClass}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {type === "values_tension" && (
        <PairExerciseForm
          discoveryId={discoveryId}
          type="values_tension"
          phase={phase.id}
          title="Values in Tension — word pairs"
          leftPlaceholder="Speed"
          rightPlaceholder="Craft"
        />
      )}
      {type === "word_choice" && (
        <PairExerciseForm
          discoveryId={discoveryId}
          type="word_choice"
          phase={phase.id}
          title="Word Choice — descriptive words"
          leftPlaceholder="Modern"
          rightPlaceholder="Timeless"
        />
      )}
      {type === "keep_cut" && (
        <form action={createKeepCutExercise} className="flex flex-col gap-3">
          <input type="hidden" name="discovery_id" value={discoveryId} />
          <input type="hidden" name="phase" value={phase.id} />
          <p className="text-sm text-white/50">
            No setup needed — attendees answer &quot;one thing you couldn&apos;t
            lose&quot; and &quot;one thing that needs to go&quot;, hidden until
            you reveal.
          </p>
          <IntroTextField />
          <SubmitButton
            className="group self-start rounded-xl glass-btn px-4 py-2 font-medium"
          ><span className="inline-flex items-center gap-3">Add exercise<ArrowIcon direction="right" /></span></SubmitButton>
        </form>
      )}
      {type === "visual_reaction" && !createdVisualReactionId && (
        <form
          action={async (formData) => {
            const { id } = await createVisualReactionExercise(formData);
            setCreatedVisualReactionId(id);
          }}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="discovery_id" value={discoveryId} />
          <input type="hidden" name="phase" value={phase.id} />
          <IntroTextField />
          <SubmitButton
            className="group self-start rounded-xl glass-btn px-4 py-2 font-medium"
          ><span className="inline-flex items-center gap-3">Next — add images<ArrowIcon direction="right" /></span></SubmitButton>
        </form>
      )}
      {type === "visual_reaction" && createdVisualReactionId && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-white/50">
            Add images and an optional caption for each.
          </p>
          <ImageManager
            exerciseId={createdVisualReactionId}
            images={(createdVisualReaction?.config as VisualReactionConfig | undefined)?.images ?? []}
            allowVideo
          />
          <button type="button" onClick={onDone} className={`group ${primaryButtonClass}`}><span className="inline-flex items-center gap-3">Done<ArrowIcon direction="right" /></span></button>
        </div>
      )}
      {type === "perceptual_map" && (
        <PerceptualMapForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "priority_ranking" && (
        <PriorityRankingForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "point_allocation" && (
        <PointAllocationForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "attendee_references" && (
        <AttendeeReferencesForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "moodboard_sort" && (
        <GallerySortForm
          discoveryId={discoveryId}
          type="moodboard_sort"
          phase={phase.id}
          title="Moodboard Sort"
          defaultBuckets={["Yes", "No", "Maybe"]}
          items={items}
          onDone={onDone}
        />
      )}
      {type === "dos_and_donts" && (
        <GallerySortForm
          discoveryId={discoveryId}
          type="dos_and_donts"
          phase={phase.id}
          title="Do's and Don'ts"
          defaultBuckets={["Never us", "Core to us"]}
          items={items}
          onDone={onDone}
        />
      )}
      {type === "colour_reaction" && (
        <ColourReactionForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "word_to_image_bridge" && (
        <GalleryChoiceForm
          discoveryId={discoveryId}
          type="word_to_image_bridge"
          phase={phase.id}
          title="Word-to-Image Bridge"
          showPrompt
          items={items}
          onDone={onDone}
        />
      )}
      {type === "typography_pairing" && (
        <GalleryChoiceForm
          discoveryId={discoveryId}
          type="typography_pairing"
          phase={phase.id}
          title="Typography Pairing"
          showPrompt={false}
          items={items}
          onDone={onDone}
        />
      )}
      {type === "journey_stage_reaction" && (
        <JourneyStageReactionForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "competitive_rating_matrix" && (
        <CompetitiveRatingMatrixForm discoveryId={discoveryId} phase={phase.id} />
      )}
      {type === "sacred_cows" && (
        <SacredCowsForm discoveryId={discoveryId} phase={phase.id} />
      )}

      {type !== "" &&
        !isQuestion &&
        type !== "visual_reaction" &&
        type !== "moodboard_sort" &&
        type !== "dos_and_donts" &&
        type !== "word_to_image_bridge" &&
        type !== "typography_pairing" && (
          <button type="button" onClick={onDone} className={secondaryButtonClass}>
            Cancel
          </button>
        )}
    </div>
  );
}
