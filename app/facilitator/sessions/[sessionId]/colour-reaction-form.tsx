"use client";

import { useRef, useState } from "react";
import { createColourReactionExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId } from "@/lib/types";

const STARTER_SWATCHES = ["#FF2252", "#3F0315", "#F4F1EA", "#1E2A3A", "#E8B34C", "#2D6A4F"];

export function ColourReactionForm({ discoveryId, phase }: { discoveryId: string; phase: PhaseId }) {
  const nextId = useRef(STARTER_SWATCHES.length);
  const [rows, setRows] = useState(STARTER_SWATCHES.map((_, i) => i));

  function addRow() {
    setRows((r) => [...r, nextId.current++]);
  }

  function removeRow(id: number) {
    setRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form action={createColourReactionExercise} className="flex flex-col gap-3">
      <input type="hidden" name="discovery_id" value={discoveryId} />
      <input type="hidden" name="phase" value={phase} />
      <p className="text-sm font-semibold text-white/70">Colour Reaction</p>
      <p className="text-sm text-white/50">
        Attendees multi-select swatches that feel right and wrong for the brand. A generic starting
        palette is filled in below — swap in real colours, or your own.
      </p>

      {rows.map((row, i) => (
        <div key={row} className="flex items-center gap-2">
          <input
            type="color"
            name="swatch_hex"
            defaultValue={STARTER_SWATCHES[i] ?? "#ffffff"}
            className="h-10 w-14 shrink-0 rounded-lg border border-white/15 bg-transparent"
          />
          <input
            type="text"
            name="swatch_label"
            placeholder="Label (optional)"
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
