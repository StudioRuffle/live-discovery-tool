"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createJourneyStageReactionExercise, updateJourneyStageReactionExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId, StageItem, StageReactionConfig } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

const wordingInputClass =
  "w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none";

export function JourneyStageReactionForm({
  discoveryId,
  phase,
  exerciseId,
  defaultStages,
  defaultIntroText,
  defaultWording,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultStages?: StageItem[];
  defaultIntroText?: string | null;
  defaultWording?: Pick<StageReactionConfig, "instruction" | "upLabel" | "downLabel">;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const nextId = useRef(defaultStages?.length ?? 1);
  const [rows, setRows] = useState(defaultStages && defaultStages.length > 0 ? defaultStages.map((_, i) => i) : [0]);

  function addRow() {
    setRows((r) => [...r, nextId.current++]);
  }

  function removeRow(id: number) {
    setRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form
      action={async (formData) => {
        await (isEditing
          ? updateJourneyStageReactionExercise(formData)
          : createJourneyStageReactionExercise(formData));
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
      <p className="text-sm font-semibold text-white/70">Journey-Stage Reaction</p>
      <p className="text-sm text-white/50">
        Attendees react up/down with an optional note to each stage of the event journey, text-only —
        no images needed.
      </p>

      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="stage_id" value={defaultStages?.[i]?.id ?? ""} />}
          <input
            type="text"
            name="stage_label"
            placeholder="Pre-event comms"
            required
            defaultValue={defaultStages?.[i]?.label}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeRow(row)}
            disabled={rows.length === 1}
            aria-label="Remove stage"
            className="shrink-0 rounded px-2 py-2 text-white/40 hover:text-brand disabled:pointer-events-none disabled:opacity-20"
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={addRow} className="self-start text-sm text-brand hover:underline">
        + Add another stage
      </button>

      <IntroTextField defaultValue={defaultIntroText} />

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">
          Button wording (optional)
        </span>
        <input
          type="text"
          name="instruction"
          defaultValue={defaultWording?.instruction ?? ""}
          placeholder="Instruction, e.g. How much should the brand stand out here? Tap one."
          className={wordingInputClass}
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            name="up_label"
            defaultValue={defaultWording?.upLabel ?? ""}
            placeholder="Thumbs up, e.g. Go big here"
            className={wordingInputClass}
          />
          <input
            type="text"
            name="down_label"
            defaultValue={defaultWording?.downLabel ?? ""}
            placeholder="Thumbs down, e.g. Keep it quiet"
            className={wordingInputClass}
          />
        </div>
      </div>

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
