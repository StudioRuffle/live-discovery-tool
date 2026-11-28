"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createColourReactionExercise, updateColourReactionExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId, Swatch } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

const STARTER_SWATCHES = ["#FF2252", "#3F0315", "#F4F1EA", "#1E2A3A", "#E8B34C", "#2D6A4F"];

export function ColourReactionForm({
  discoveryId,
  phase,
  exerciseId,
  defaultSwatches,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultSwatches?: Swatch[];
  defaultIntroText?: string | null;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const rowSource = defaultSwatches && defaultSwatches.length > 0 ? defaultSwatches : null;
  const nextId = useRef(rowSource?.length ?? STARTER_SWATCHES.length);
  const [rows, setRows] = useState(
    rowSource ? rowSource.map((_, i) => i) : STARTER_SWATCHES.map((_, i) => i)
  );

  function addRow() {
    setRows((r) => [...r, nextId.current++]);
  }

  function removeRow(id: number) {
    setRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form
      action={async (formData) => {
        await (isEditing ? updateColourReactionExercise(formData) : createColourReactionExercise(formData));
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
      <p className="text-sm font-semibold text-white/70">Colour Reaction</p>
      <p className="text-sm text-white/50">
        Attendees multi-select swatches that feel right and wrong for the brand.
        {!rowSource && " A generic starting palette is filled in below — swap in real colours, or your own."}
      </p>

      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="swatch_id" value={rowSource?.[i]?.id ?? ""} />}
          <input
            type="color"
            name="swatch_hex"
            defaultValue={rowSource?.[i]?.hex ?? STARTER_SWATCHES[i] ?? "#ffffff"}
            className="h-10 w-14 shrink-0 rounded-lg border border-white/15 bg-transparent"
          />
          <input
            type="text"
            name="swatch_label"
            placeholder="Label (optional)"
            defaultValue={rowSource?.[i]?.label}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeRow(row)}
            disabled={rows.length === 1}
            aria-label="Remove swatch"
            className="shrink-0 rounded px-2 py-2 text-white/40 hover:text-brand disabled:pointer-events-none disabled:opacity-20"
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={addRow} className="self-start text-sm text-brand hover:underline">
        + Add another swatch
      </button>

      <IntroTextField defaultValue={defaultIntroText} hintDefault="Tap once for right for the brand, twice for wrong, again to clear." />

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
