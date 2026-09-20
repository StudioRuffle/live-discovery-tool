"use client";

import { useRef, useState } from "react";
import { createGallerySortExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import { ImageManager } from "./exercises/[exerciseId]/image-manager";
import type { Exercise, ExerciseType, GallerySortConfig, PhaseId } from "@/lib/types";

// Shared by moodboard_sort and dos_and_donts (isGallerySortType) - same
// two-step create-then-upload pattern as visual_reaction: the exercise
// row (with its bucket labels) is created first, then this shows the
// image manager inline so the facilitator never leaves the builder.
// `items` is the same revalidated-on-upload list ItemAdder already has,
// looked up by id so the manager's grid reflects every upload/label edit
// without this component keeping its own stale copy of `config.images`.
export function GallerySortForm({
  discoveryId,
  type,
  phase,
  title,
  defaultBuckets,
  items,
  onDone,
}: {
  discoveryId: string;
  type: ExerciseType;
  phase: PhaseId;
  title: string;
  defaultBuckets: string[];
  items: Exercise[];
  onDone: () => void;
}) {
  const nextId = useRef(defaultBuckets.length);
  const [bucketRows, setBucketRows] = useState(defaultBuckets.map((_, i) => i));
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
          className="self-start rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark"
        >
          Done
        </button>
      </div>
    );
  }

  return (
    <form
      action={async (formData) => {
        const { id } = await createGallerySortExercise(formData);
        setCreatedId(id);
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="discovery_id" value={discoveryId} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="phase" value={phase} />
      <p className="text-sm font-semibold text-white/70">{title}</p>

      <p className="text-xs font-semibold uppercase tracking-wide text-white/45">Buckets</p>
      {bucketRows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          <input
            type="text"
            name="bucket_label"
            required
            defaultValue={defaultBuckets[i]}
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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

      <IntroTextField />

      <button
        type="submit"
        className="self-start rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark"
      >
        Next — add images
      </button>
    </form>
  );
}
