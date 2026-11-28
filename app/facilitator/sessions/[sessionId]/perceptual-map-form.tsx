"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import { createPerceptualMapExercise, updatePerceptualMapExercise } from "../../actions";
import { IntroTextField } from "./intro-text-field";
import type { Competitor, PerceptualMapConfig, PhaseId } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

export function PerceptualMapForm({
  discoveryId,
  phase,
  exerciseId,
  defaultConfig,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultConfig?: PerceptualMapConfig;
  defaultIntroText?: string | null;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const defaultCompetitors = defaultConfig?.competitors;
  const nextId = useRef(defaultCompetitors?.length ?? 1);
  const [rows, setRows] = useState(
    defaultCompetitors && defaultCompetitors.length > 0 ? defaultCompetitors.map((_, i) => i) : [0]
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
        await (isEditing ? updatePerceptualMapExercise(formData) : createPerceptualMapExercise(formData));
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
      <p className="text-sm font-semibold text-white/70">Perceptual Map</p>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            name="x_left"
            placeholder="Legacy"
            required
            defaultValue={defaultConfig?.xAxis.left}
            className="w-full min-w-0 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <span className="text-white/30">↔</span>
          <input
            type="text"
            name="x_right"
            placeholder="Emerging"
            required
            defaultValue={defaultConfig?.xAxis.right}
            className="w-full min-w-0 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            name="y_bottom"
            placeholder="Regional"
            required
            defaultValue={defaultConfig?.yAxis.bottom}
            className="w-full min-w-0 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <span className="text-white/30">↕</span>
          <input
            type="text"
            name="y_top"
            placeholder="National"
            required
            defaultValue={defaultConfig?.yAxis.top}
            className="w-full min-w-0 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
        </div>
      </div>

      <p className="text-sm font-semibold text-white/70">Competitors</p>
      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && (
            <input type="hidden" name="competitor_id" value={(defaultCompetitors?.[i] as Competitor)?.id ?? ""} />
          )}
          <input
            type="text"
            name="competitor_name"
            placeholder="Competitor name"
            required
            defaultValue={defaultCompetitors?.[i]?.name}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeRow(row)}
            disabled={rows.length === 1}
            aria-label="Remove competitor"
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
        + Add another competitor
      </button>

      <IntroTextField defaultValue={defaultIntroText} hintDefault="Drag each name onto the map to show where it sits today." />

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
