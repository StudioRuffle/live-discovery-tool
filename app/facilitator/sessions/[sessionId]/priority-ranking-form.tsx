"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createPriorityRankingExercise, updatePriorityRankingExercise } from "../../actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId, RankItem } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

export function PriorityRankingForm({
  discoveryId,
  phase,
  exerciseId,
  defaultItems,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultItems?: RankItem[];
  defaultIntroText?: string | null;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const nextId = useRef(defaultItems?.length ?? 1);
  const [rows, setRows] = useState(defaultItems && defaultItems.length > 0 ? defaultItems.map((_, i) => i) : [0]);

  function addRow() {
    setRows((r) => [...r, nextId.current++]);
  }

  function removeRow(id: number) {
    setRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form
      action={async (formData) => {
        await (isEditing ? updatePriorityRankingExercise(formData) : createPriorityRankingExercise(formData));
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
      <p className="text-sm font-semibold text-white/70">Priority Ranking</p>
      <p className="text-sm text-white/50">
        Attendees reorder the list with up/down arrows, most important first.
      </p>

      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="item_id" value={defaultItems?.[i]?.id ?? ""} />}
          <input
            type="text"
            name="item_label"
            placeholder="Item to rank"
            required
            defaultValue={defaultItems?.[i]?.label}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeRow(row)}
            disabled={rows.length === 1}
            aria-label="Remove item"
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
        + Add another item
      </button>

      <IntroTextField defaultValue={defaultIntroText} hintDefault="Tap them in order, most important first." />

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
