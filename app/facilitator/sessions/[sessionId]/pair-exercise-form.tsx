"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createPairExercise, updatePairExercise } from "../../actions";
import { IntroTextField } from "./intro-text-field";
import type { ExerciseType, Pair, PhaseId } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

// One shared form for every forced-choice-pair exercise type - only the
// type and placeholder copy differ per instance (see session-builder.tsx).
// Doubles as the edit form when `exerciseId` is given: pre-filled rows
// (each carrying its original pair's id via a hidden input, so
// updatePairExercise can reuse it rather than minting a new one and
// orphaning past responses), posting to updatePairExercise instead of
// create, with a Cancel button alongside Save.
export function PairExerciseForm({
  discoveryId,
  type,
  phase,
  title,
  leftPlaceholder,
  rightPlaceholder,
  exerciseId,
  defaultPairs,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  type: ExerciseType;
  phase: PhaseId;
  title: string;
  leftPlaceholder: string;
  rightPlaceholder: string;
  exerciseId?: string;
  defaultPairs?: Pair[];
  defaultIntroText?: string | null;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const nextId = useRef(defaultPairs?.length ?? 1);
  const [rows, setRows] = useState(defaultPairs && defaultPairs.length > 0 ? defaultPairs.map((_, i) => i) : [0]);

  function addRow() {
    setRows((r) => [...r, nextId.current++]);
  }

  function removeRow(id: number) {
    setRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form
      action={async (formData) => {
        await (isEditing ? updatePairExercise(formData) : createPairExercise(formData));
        if (isEditing) onDone?.();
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

      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="pair_id" value={defaultPairs?.[i]?.id ?? ""} />}
          <input
            type="text"
            name="pair_left"
            placeholder={leftPlaceholder}
            required
            defaultValue={defaultPairs?.[i]?.left}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <span className="text-white/30">vs</span>
          <input
            type="text"
            name="pair_right"
            placeholder={rightPlaceholder}
            required
            defaultValue={defaultPairs?.[i]?.right}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeRow(row)}
            disabled={rows.length === 1}
            aria-label="Remove pair"
            className="shrink-0 rounded px-2 py-2 text-white/40 hover:text-brand disabled:pointer-events-none disabled:opacity-20"
          >
            ✕
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        className="self-start text-sm text-brand hover:underline"
      >
        + Add another pair
      </button>

      <IntroTextField defaultValue={defaultIntroText} hintDefault="Slide towards the word that fits best." />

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
