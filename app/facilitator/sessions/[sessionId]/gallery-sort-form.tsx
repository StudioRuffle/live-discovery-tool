"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createGallerySortExercise, updateGallerySortExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import { ImageManager } from "./exercises/[exerciseId]/image-manager";
import type { Exercise, ExerciseType, GallerySortBucket, GallerySortConfig, PhaseId } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

// Shared by moodboard_sort and dos_and_donts (isGallerySortType). Create
// mode is the two-step create-then-upload pattern shared with
// visual_reaction: the exercise row (with its bucket labels) is created
// first, then this shows the image manager inline so the facilitator
// never leaves the builder. Edit mode (`exerciseId` given) skips straight
// to editing the bucket labels - images are already there and stay
// manageable via the separate "Upload images" link, so re-showing
// ImageManager here would just duplicate that.
export function GallerySortForm({
  discoveryId,
  type,
  phase,
  title,
  defaultBuckets,
  items,
  exerciseId,
  defaultExistingBuckets,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  type: ExerciseType;
  phase: PhaseId;
  title: string;
  defaultBuckets: string[];
  items: Exercise[];
  exerciseId?: string;
  defaultExistingBuckets?: GallerySortBucket[];
  defaultIntroText?: string | null;
  onDone: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const rowSource = defaultExistingBuckets;
  const nextId = useRef(rowSource?.length ?? defaultBuckets.length);
  const [bucketRows, setBucketRows] = useState(
    rowSource && rowSource.length > 0 ? rowSource.map((_, i) => i) : defaultBuckets.map((_, i) => i)
  );
  const [createdId, setCreatedId] = useState<string | null>(null);
  const created = items.find((i) => i.id === createdId);
  const createdConfig = created?.config as GallerySortConfig | undefined;

  function addBucket() {
    setBucketRows((r) => [...r, nextId.current++]);
  }

  function removeBucket(id: number) {
    setBucketRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  if (createdId) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-white/50">
          Add images. Attendees sort each into one of:{" "}
          {createdConfig?.buckets.map((b) => b.label).join(" / ")}.
        </p>
        <ImageManager exerciseId={createdId} images={createdConfig?.images ?? []} />
        <button
          type="button"
          onClick={onDone}
          className="group self-start rounded-xl glass-btn px-4 py-2 font-medium"
        ><span className="inline-flex items-center gap-3">Done<ArrowIcon direction="right" /></span></button>
      </div>
    );
  }

  return (
    <form
      action={async (formData) => {
        if (isEditing) {
          await updateGallerySortExercise(formData);
          onDone();
          return;
        }
        const { id } = await createGallerySortExercise(formData);
        setCreatedId(id);
      }}
      className="flex flex-col gap-3"
    >
      {isEditing ? (
        <input type="hidden" name="exercise_id" value={exerciseId} />
      ) : (
        <>
          <input type="hidden" name="discovery_id" value={discoveryId} />
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="phase" value={phase} />
        </>
      )}
      <p className="text-sm font-semibold text-white/70">{title}</p>

      <p className="text-xs font-semibold uppercase tracking-wide text-white/45">Buckets</p>
      {bucketRows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="bucket_id" value={rowSource?.[i]?.id ?? ""} />}
          <input
            type="text"
            name="bucket_label"
            required
            defaultValue={rowSource?.[i]?.label ?? defaultBuckets[i]}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeBucket(row)}
            disabled={bucketRows.length === 1}
            aria-label="Remove bucket"
            className="shrink-0 rounded px-2 py-2 text-white/40 hover:text-brand disabled:pointer-events-none disabled:opacity-20"
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={addBucket} className="self-start text-sm text-brand hover:underline">
        + Add another bucket
      </button>

      <IntroTextField defaultValue={defaultIntroText} />

      <div className="flex gap-2">
        <SubmitButton
          className="group self-start rounded-xl glass-btn px-4 py-2 font-medium"
        ><span className="inline-flex items-center gap-3">{isEditing ? "Save" : "Next — add images"}<ArrowIcon direction="right" /></span></SubmitButton>
        {isEditing && (
          <button
            type="button"
            onClick={onDone}
            className="self-start rounded-xl glass px-4 py-2 font-semibold text-white"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
