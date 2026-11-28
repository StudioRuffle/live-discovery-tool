"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useState } from "react";
import { createGalleryChoiceExercise, updateGalleryChoiceExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import { ImageManager } from "./exercises/[exerciseId]/image-manager";
import type { Exercise, ExerciseType, GalleryChoiceConfig, PhaseId } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

// Shared by word_to_image_bridge and typography_pairing (isGalleryChoiceType)
// - create mode is the two-step create-then-upload pattern shared with
// GallerySortForm/visual_reaction. `showPrompt` is the only difference
// between the two: word_to_image_bridge asks for the bridge word,
// typography_pairing skips it. Edit mode (`exerciseId` given) skips
// straight to editing the prompt - images stay manageable via the
// separate "Upload images" link.
export function GalleryChoiceForm({
  discoveryId,
  type,
  phase,
  title,
  showPrompt,
  items,
  exerciseId,
  defaultPrompt,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  type: ExerciseType;
  phase: PhaseId;
  title: string;
  showPrompt: boolean;
  items: Exercise[];
  exerciseId?: string;
  defaultPrompt?: string;
  defaultIntroText?: string | null;
  onDone: () => void;
}) {
  const isEditing = Boolean(exerciseId);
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
          className="group self-start rounded-xl glass-btn px-4 py-2 font-medium"
        ><span className="inline-flex items-center gap-3">Done<ArrowIcon direction="right" /></span></button>
      </div>
    );
  }

  return (
    <form
      action={async (formData) => {
        if (isEditing) {
          await updateGalleryChoiceExercise(formData);
          onDone();
          return;
        }
        const { id } = await createGalleryChoiceExercise(formData);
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
            defaultValue={defaultPrompt}
            className="w-full rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
        </label>
      )}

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
