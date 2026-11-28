"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRef, useState } from "react";
import {
  createCompetitiveRatingMatrixExercise,
  updateCompetitiveRatingMatrixExercise,
} from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { Competitor, PhaseId, RatingTrait } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

export function CompetitiveRatingMatrixForm({
  discoveryId,
  phase,
  exerciseId,
  defaultCompetitors,
  defaultTraits,
  defaultIntroText,
  onDone,
}: {
  discoveryId: string;
  phase: PhaseId;
  exerciseId?: string;
  defaultCompetitors?: Competitor[];
  defaultTraits?: RatingTrait[];
  defaultIntroText?: string | null;
  onDone?: () => void;
}) {
  const isEditing = Boolean(exerciseId);
  const nextCompetitorId = useRef(defaultCompetitors?.length ?? 2);
  const [competitorRows, setCompetitorRows] = useState(
    defaultCompetitors && defaultCompetitors.length > 0 ? defaultCompetitors.map((_, i) => i) : [0, 1]
  );
  const nextTraitId = useRef(defaultTraits?.length ?? 1);
  const [traitRows, setTraitRows] = useState(
    defaultTraits && defaultTraits.length > 0 ? defaultTraits.map((_, i) => i) : [0]
  );

  function addCompetitor() {
    setCompetitorRows((r) => [...r, nextCompetitorId.current++]);
  }
  function removeCompetitor(id: number) {
    setCompetitorRows((r) => (r.length > 2 ? r.filter((row) => row !== id) : r));
  }
  function addTrait() {
    setTraitRows((r) => [...r, nextTraitId.current++]);
  }
  function removeTrait(id: number) {
    setTraitRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form
      action={async (formData) => {
        await (isEditing
          ? updateCompetitiveRatingMatrixExercise(formData)
          : createCompetitiveRatingMatrixExercise(formData));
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
      <p className="text-sm font-semibold text-white/70">Competitive Rating Matrix</p>
      <p className="text-sm text-white/50">
        Attendees rate every competitor across every trait, 1-5. Include &quot;Us&quot; as one of the
        competitors to rate alongside the others.
      </p>

      <p className="text-xs font-semibold uppercase tracking-wide text-white/45">Competitors</p>
      {competitorRows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && (
            <input type="hidden" name="competitor_id" value={defaultCompetitors?.[i]?.id ?? ""} />
          )}
          <input
            type="text"
            name="competitor_name"
            placeholder={i === 0 ? "Us" : "Competitor name"}
            defaultValue={defaultCompetitors?.[i]?.name ?? (i === 0 ? "Us" : undefined)}
            required
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeCompetitor(row)}
            disabled={competitorRows.length === 2}
            aria-label="Remove competitor"
            className="shrink-0 rounded px-2 py-2 text-white/40 hover:text-brand disabled:pointer-events-none disabled:opacity-20"
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={addCompetitor} className="self-start text-sm text-brand hover:underline">
        + Add another competitor
      </button>

      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-white/45">Traits</p>
      {traitRows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          {isEditing && <input type="hidden" name="trait_id" value={defaultTraits?.[i]?.id ?? ""} />}
          <input
            type="text"
            name="trait_label"
            placeholder="Innovation"
            required
            defaultValue={defaultTraits?.[i]?.label}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => removeTrait(row)}
            disabled={traitRows.length === 1}
            aria-label="Remove trait"
            className="shrink-0 rounded px-2 py-2 text-white/40 hover:text-brand disabled:pointer-events-none disabled:opacity-20"
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={addTrait} className="self-start text-sm text-brand hover:underline">
        + Add another trait
      </button>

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
