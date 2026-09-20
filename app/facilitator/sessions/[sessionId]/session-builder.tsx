"use client";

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
} from "../../actions";
import { createQuestionItem, updateQuestionItem } from "./question-item-actions";
import { DeleteExerciseButton } from "./delete-exercise-button";
import { CopyEmailButton } from "./copy-email-button";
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
import { IntroTextField } from "./intro-text-field";
import { KIND_OPTIONS, QuestionFields } from "./question-fields";
import { ImageManager } from "./exercises/[exerciseId]/image-manager";
import { BuildTemplateButtons } from "./build-template-buttons";
import type {
  Delivery,
  Discovery,
  Exercise,
  ExerciseType,
  QuestionItemConfig,
  QuestionnaireQuestionKind,
  VisualReactionConfig,
} from "@/lib/types";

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
];

type ItemType = QuestionnaireQuestionKind | ExerciseType;

const cardClass = "flex flex-col gap-4 rounded-2xl border border-white/15 bg-white/[0.03] p-5";
const nestedCardClass = "flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4";
const primaryButtonClass =
  "self-start rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50";
const secondaryButtonClass =
  "self-start rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:border-white/40";

function isQuestionKind(value: string): value is QuestionnaireQuestionKind {
  return KIND_OPTIONS.some((k) => k.value === value);
}

function itemLabel(item: Exercise): string {
  if (item.type === "question") {
    const label = KIND_OPTIONS.find((k) => k.value === ((item.config as QuestionItemConfig).kind ?? "text"))?.label;
    return label ?? "Question";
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
}: {
  sessionId: string;
  siteUrl: string;
  discoveries: Discovery[];
  items: Exercise[];
  isOpen: boolean;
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
  items,
  isOpen,
}: {
  sessionId: string;
  siteUrl: string;
  discovery: Discovery;
  items: Exercise[];
  isOpen: boolean;
}) {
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
        `Delete "${discovery.name}"? Every item in it and any responses already submitted will be deleted. This can't be undone.`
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
              className="min-w-0 rounded-lg border border-transparent bg-transparent px-1 font-display text-2xl outline-none focus:border-line focus:bg-white/[0.04]"
            />
          ) : (
            <h2 className="font-display text-2xl">{discovery.name}</h2>
          )}
          <span className="shrink-0 rounded-full border border-line px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-white/60">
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
        <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-white/[0.03] px-4 py-3">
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
            isOpen={isOpen}
          />
        ))}
        {unassigned.length > 0 && (
          <section className={nestedCardClass}>
            <h3 className="font-display text-lg">Unassigned</h3>
            <ul className="flex flex-col gap-2">
              {unassigned.map((item, i) => (
                <ItemRow
                  key={item.id}
                  sessionId={sessionId}
                  discoveryId={discovery.id}
                  item={item}
                  isFirst={i === 0}
                  isLast={i === unassigned.length - 1}
                  isOpen={isOpen}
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
          className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Delivery</span>
        <div className="flex overflow-hidden self-start rounded-full border border-line text-sm font-semibold">
          <button
            type="button"
            onClick={() => setDelivery("async")}
            className={`px-3 py-1.5 transition ${delivery === "async" ? "bg-brand text-white" : "text-white/60 hover:text-white/85"}`}
          >
            Async — their own time
          </button>
          <button
            type="button"
            onClick={() => setDelivery("live")}
            className={`px-3 py-1.5 transition ${delivery === "live" ? "bg-brand text-white" : "text-white/60 hover:text-white/85"}`}
          >
            Live — in the room
          </button>
        </div>
      </label>
      <div className="flex gap-2">
        <button type="submit" className={primaryButtonClass}>
          Add discovery
        </button>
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
  isOpen,
}: {
  sessionId: string;
  discoveryId: string;
  phase: Phase;
  items: Exercise[];
  isOpen: boolean;
}) {
  const [adding, setAdding] = useState(false);

  if (!isOpen && items.length === 0) return null;

  return (
    <section className={nestedCardClass}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg">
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
              isFirst={i === 0}
              isLast={i === items.length - 1}
              isOpen={isOpen}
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
            onDone={() => setAdding(false)}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={secondaryButtonClass}>
            + Add item
          </button>
        ))}
    </section>
  );
}

function ItemRow({
  sessionId,
  discoveryId,
  item,
  isFirst,
  isLast,
  isOpen,
}: {
  sessionId: string;
  discoveryId: string;
  item: Exercise;
  isFirst: boolean;
  isLast: boolean;
  isOpen: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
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

  if (editing && isQuestion) {
    const config = item.config as QuestionItemConfig;
    return (
      <li className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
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
            className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
          <input
            type="text"
            name="help"
            placeholder="Helper text (optional)"
            defaultValue={config.help}
            className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
          <QuestionFields kind={config.kind ?? "text"} defaults={config} />
          <div className="flex gap-2">
            <button type="submit" className={primaryButtonClass}>
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className={secondaryButtonClass}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-white/40">{itemLabel(item)}</p>
        <p className="truncate text-sm capitalize text-white/90">{itemPreview(item)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {isGalleryBased && imageCount === 0 && isOpen && (
          <Link
            href={`/facilitator/sessions/${sessionId}/exercises/${item.id}`}
            className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white transition hover:bg-brand-dark"
          >
            Upload images &rarr;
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
            {isQuestion && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                disabled={busy}
                className="px-2 py-1 text-sm font-semibold text-brand hover:underline disabled:opacity-40"
              >
                Edit
              </button>
            )}
            <DeleteExerciseButton sessionId={sessionId} exerciseId={item.id} />
          </>
        )}
      </div>
    </li>
  );
}

function ItemAdder({
  discoveryId,
  phase,
  items,
  onDone,
}: {
  discoveryId: string;
  phase: Phase;
  items: Exercise[];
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
          className="w-full rounded-xl border border-white/15 bg-ink px-3 py-2 text-sm text-white outline-none focus:border-brand"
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
              className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
            />
          </label>
          <input
            type="text"
            name="help"
            placeholder="Helper text (optional)"
            className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
          <QuestionFields kind={type} />
          <div className="flex gap-2">
            <button type="submit" className={primaryButtonClass}>
              Add question
            </button>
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
          <button
            type="submit"
            className="self-start rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark"
          >
            Add exercise
          </button>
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
          <button
            type="submit"
            className="self-start rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark"
          >
            Next — add images
          </button>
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
          />
          <button type="button" onClick={onDone} className={primaryButtonClass}>
            Done
          </button>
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
