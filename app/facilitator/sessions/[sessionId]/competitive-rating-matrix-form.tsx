"use client";

import { useRef, useState } from "react";
import { createCompetitiveRatingMatrixExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId } from "@/lib/types";

export function CompetitiveRatingMatrixForm({ discoveryId, phase }: { discoveryId: string; phase: PhaseId }) {
  const nextCompetitorId = useRef(2);
  const [competitorRows, setCompetitorRows] = useState([0, 1]);
  const nextTraitId = useRef(1);
  const [traitRows, setTraitRows] = useState([0]);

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
    <form action={createCompetitiveRatingMatrixExercise} className="flex flex-col gap-3">
      <input type="hidden" name="discovery_id" value={discoveryId} />
      <input type="hidden" name="phase" value={phase} />
      <p className="text-sm font-semibold text-white/70">Competitive Rating Matrix</p>
      <p className="text-sm text-white/50">
        Attendees rate every competitor across every trait, 1-5. Include &quot;Us&quot; as one of the
        competitors to rate alongside the others.
      </p>

      <p className="text-xs font-semibold uppercase tracking-wide text-white/45">Competitors</p>
      {competitorRows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          <input
            type="text"
            name="competitor_name"
            placeholder={i === 0 ? "Us" : "Competitor name"}
            defaultValue={i === 0 ? "Us" : undefined}
            required
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
      {traitRows.map((row) => (
        <div key={row} className="flex items-center gap-2">
          <input
            type="text"
            name="trait_label"
            placeholder="Innovation"
            required
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
