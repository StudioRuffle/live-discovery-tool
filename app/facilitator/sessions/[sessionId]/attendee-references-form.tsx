"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { createAttendeeReferencesExercise, updateAttendeeReferencesExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

// No facilitator-authored content to collect beyond the max count -
// attendees upload their own images and reasoning (see
// AttendeeReferencesConfig/attendee-reference-input.tsx).
export function AttendeeReferencesForm({
  discoveryId,
  phase,
  exerciseId,
  defaultMaxReferences,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultMaxReferences?: number;
  defaultIntroText?: string | null;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);

  return (
    <form
      action={async (formData) => {
        await (isEditing
          ? updateAttendeeReferencesExercise(formData)
          : createAttendeeReferencesExercise(formData));
        if (isEditing) onDone?.();
      }}
      className="flex flex-col gap-3"
    >
      {isEditing ? (
        <input type="hidden" name="exercise_id" value={exerciseId} />
      ) : (
        <>
          <input type="hidden" name="discovery_id" value={discoveryId} />
          <input type="hidden" name="phase" value={phase} />
        </>
      )}
      <p className="text-sm font-semibold text-white/70">Attendee-Sourced References</p>
      <p className="text-sm text-white/50">
        Attendees upload their own images from their device, each with a short &quot;why&quot; - no
        setup needed beyond how many you want.
      </p>

      <label className="flex max-w-[10rem] flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Max references</span>
        <input
          type="number"
          name="max_references"
          min={1}
          max={10}
          defaultValue={defaultMaxReferences ?? 3}
          className="w-full rounded-xl glass-field px-3 py-2 text-white outline-none"
        />
      </label>

      <IntroTextField defaultValue={defaultIntroText} />

      <div className="mt-2 flex gap-2">
        <SubmitButton
          className="group self-start rounded-xl glass-btn px-4 py-2 font-medium"
        ><span className="inline-flex items-center gap-3">{isEditing ? "Save" : "Add exercise"}<ArrowIcon direction="right" /></span></SubmitButton>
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
