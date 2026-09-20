"use client";

import { useRef, useState } from "react";
import { createPointAllocationExercise } from "./new-exercise-actions";
import { IntroTextField } from "./intro-text-field";
import type { PhaseId } from "@/lib/types";

export function PointAllocationForm({ discoveryId, phase }: { discoveryId: string; phase: PhaseId }) {
  const nextId = useRef(1);
  const [rows, setRows] = useState([0]);

  function addRow() {
    setRows((r) => [...r, nextId.current++]);
  }

  function removeRow(id: number) {
    setRows((r) => (r.length > 1 ? r.filter((row) => row !== id) : r));
  }

  return (
    <form action={createPointAllocationExercise} className="flex flex-col gap-3">
      <input type="hidden" name="discovery_id" value={discoveryId} />
      <input type="hidden" name="phase" value={phase} />
      <p className="text-sm font-semibold text-white/70">Point Allocation</p>
      <p className="text-sm text-white/50">Attendees split a fixed point budget across these items.</p>

      <label className="flex max-w-[10rem] flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white/45">Total points</span>
        <input
          type="number"
          name="total_points"
          min={1}
          defaultValue={100}
          className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
        />
      </label>

      {rows.map((row) => (
        <div key={row} className="flex items-center gap-2">
          <input
            type="text"
            name="item_label"
            placeholder="Item to allocate points to"
            required
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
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
