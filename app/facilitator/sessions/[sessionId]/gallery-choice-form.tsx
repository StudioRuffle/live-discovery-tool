"use client";

import { useState } from "react";
import { createGalleryChoiceExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import { ImageManager } from "./exercises/[exerciseId]/image-manager";
import type { Exercise, ExerciseType, GalleryChoiceConfig, PhaseId } from "@/lib/types";

// Shared by word_to_image_bridge and typography_pairing (isGalleryChoiceType)
// - same two-step create-then-upload pattern as GallerySortForm/
// visual_reaction. `showPrompt` is the only difference between the two:
// word_to_image_bridge asks for the bridge word, typography_pairing skips it.
export function GalleryChoiceForm({
  discoveryId,
  type,
  phase,
  title,
  showPrompt,
  items,
  onDone,
}: {
  discoveryId: string;
  type: ExerciseType;
  phase: PhaseId;
  title: string;
  showPrompt: boolean;
  items: Exercise[];
  onDone: () => void;
}) {
  const [createdId, setCreatedId] = useState<string | null>(null);
  const created = items.find((i) => i.id === createdId);
  const createdConfig = created?.config as GalleryChoiceConfig | undefined;

  if (createdId) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-white/50">
          Add images. Attendees pick the one that feels most
          {createdConfig?.prompt ? ` "${createdConfig.prompt}"` : " right to them"}.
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
        const { id } = await createGalleryChoiceExercise(formData);
        setCreatedId(id);
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="discovery_id" value={discoveryId} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="phase" value={phase} />
      <p className="text-sm font-semibold text-white/70">{title}</p>

      {showPrompt && (
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-white/45">
            Bridge word
          </span>
          <input
            type="text"
            name="prompt"
            required
            placeholder="Bold"
            className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
        </label>
      )}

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
