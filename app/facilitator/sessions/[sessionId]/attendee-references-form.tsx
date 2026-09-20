"use client";

import { createAttendeeReferencesExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId } from "@/lib/types";

// No facilitator-authored content to collect beyond the max count -
// attendees upload their own images and reasoning (see
// AttendeeReferencesConfig/attendee-reference-input.tsx).
export function AttendeeReferencesForm({ discoveryId, phase }: { discoveryId: string; phase: PhaseId }) {
  return (
    <form action={createAttendeeReferencesExercise} className="flex flex-col gap-3">
      <input type="hidden" name="discovery_id" value={discoveryId} />
      <input type="hidden" name="phase" value={phase} />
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
          defaultValue={3}
          className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
        />
      </label>

      <IntroTextField />

      <button
        type="submit"
        className="mt-2 self-start rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark"
      >
        Add exercise
      </button>
    </form>
  );
}
