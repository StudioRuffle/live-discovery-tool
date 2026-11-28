"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createPointAllocationExercise, updatePointAllocationExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { AllocationItem, PhaseId } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

export function PointAllocationForm({
  discoveryId,
  phase,
  exerciseId,
  defaultItems,
  defaultTotalPoints,
  defaultScorecard,
  defaultSeats,
  defaultCardTitle,
  defaultCardSubtitle,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultItems?: AllocationItem[];
  defaultTotalPoints?: number;
  defaultScorecard?: boolean;
  defaultSeats?: boolean;
  defaultCardTitle?: string;
  defaultCardSubtitle?: string;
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
        await (isEditing ? updatePointAllocationExercise(formData) : createPointAllocationExercise(formData));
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
      <p className="text-sm font-semibold text-white/70">Point Allocation</p>
      <p className="text-sm text-white/50">Attendees split a fixed point budget across these items.</p>

      <label className="flex max-w-[10rem] flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Total points</span>
        <input
          type="number"
          name="total_points"
          min={1}
          defaultValue={defaultTotalPoints ?? 100}
          className="w-full rounded-xl glass-field px-3 py-2 text-white outline-none"
        />
      </label>

      <label className="flex items-center gap-2 text-sm text-white/70">
        <input type="checkbox" name="scorecard" defaultChecked={defaultScorecard} className="h-4 w-4 accent-[var(--color-brand)]" />
        Show as a scorecard (one trading card, each item a stat on it)
      </label>
      <label className="flex items-center gap-2 text-sm text-white/70">
        <input type="checkbox" name="seats" defaultChecked={defaultSeats} className="h-4 w-4 accent-[var(--color-brand)]" />
        Show as seats (a row of people that fill in colour, one colour per item. Needs a budget like 300, 100 or 60)
      </label>
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Card title (scorecard only)</span>
          <input type="text" name="card_title" defaultValue={defaultCardTitle} placeholder="EDGE" className="w-full rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none" />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Small line under it</span>
          <input type="text" name="card_subtitle" defaultValue={defaultCardSubtitle} placeholder="2029 edition" className="w-full rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none" />
        </label>
      </div>

      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="item_id" value={defaultItems?.[i]?.id ?? ""} />}
          <input
            type="text"
            name="item_label"
            placeholder="Item to allocate points to"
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
      <button type="button" onClick={addRow} className="self-start text-sm text-brand hover:underline">
        + Add another item
      </button>

      <IntroTextField defaultValue={defaultIntroText} hintDefault="Pick who the seats are for, then tap empty seats to fill them. (Seats display only.)" />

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
