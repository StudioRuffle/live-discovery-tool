"use client";

import { useState } from "react";
import type { Exercise, PhaseId, QuestionItemConfig } from "@/lib/types";
import { PHASES, type Phase } from "@/lib/phases";
import { reorderExercise, updateExercisePhase } from "../../actions";
import { DragHandle, useRowDrag } from "./drag-reorder";
import { createAgreedItem, createHoldItem, createMomentsItem, updateAgreedLabel } from "./moments-actions";
import { DeleteExerciseButton } from "./delete-exercise-button";
import { MomentsBlock } from "./moments-block";
import { isMomentsItem } from "@/lib/facilitator-only";
import { SubmitButton } from "@/components/submit-button";

type Source = { id: string; label: string };

// An evidence or agreement item, shown in a phase's list like any other item
// (it can be moved, re-phased and removed), but it only ever appears in Present.
export function FacilitatorOnlyRow({
  sessionId,
  discoveryId,
  item,
  sources,
  isFirst,
  isLast,
  isOpen,
}: {
  sessionId: string;
  discoveryId: string;
  item: Exercise;
  sources: Source[];
  isFirst: boolean;
  isLast: boolean;
  isOpen: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const moments = isMomentsItem(item);
  const config = item.config as QuestionItemConfig;
  const [label, setLabel] = useState(config.text ?? "");
  const dnd = useRowDrag({ itemId: item.id, discoveryId, phase: item.phase ?? null, enabled: isOpen });

  async function move(direction: -1 | 1) {
    setBusy(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("discovery_id", discoveryId);
    formData.set("exercise_id", item.id);
    formData.set("direction", String(direction));
    try {
      await reorderExercise(formData);
    } finally {
      setBusy(false);
    }
  }
  async function movePhase(phase: PhaseId | "") {
    setBusy(true);
    const formData = new FormData();
    formData.set("exercise_id", item.id);
    formData.set("phase", phase);
    try {
      await updateExercisePhase(formData);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li {...dnd.rowProps} className={`relative flex flex-col gap-3 rounded-xl border border-dashed border-white/20 py-3 pl-10 pr-4 transition-opacity ${dnd.indicator} ${dnd.dragging ? "opacity-40" : ""}`}>
      {isOpen && <DragHandle handleProps={dnd.handleProps} />}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand/80">
            {moments ? "Evidence · Present only" : "Agreement · Present only"}
          </p>
          {moments || !isOpen ? (
            <p className="truncate text-sm text-white/90">{moments ? "Answers from earlier, shown here" : config.text}</p>
          ) : (
            <input
              id={`agreed-label-${item.id}`}
              aria-label="What the room is agreeing"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onBlur={() => label.trim() && label.trim() !== config.text && updateAgreedLabel(item.id, label)}
              className="w-full rounded-lg border border-transparent bg-transparent px-1 text-sm text-white/90 outline-none focus:border-line focus:bg-white/[0.04]"
            />
          )}
        </div>
        {isOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => move(-1)} disabled={busy || isFirst} aria-label="Move up" className="px-1.5 py-1 text-white/50 hover:text-brand disabled:opacity-20">
              ▲
            </button>
            <button type="button" onClick={() => move(1)} disabled={busy || isLast} aria-label="Move down" className="px-1.5 py-1 text-white/50 hover:text-brand disabled:opacity-20">
              ▼
            </button>
            <select
              id={`phase-${item.id}`}
              value={item.phase ?? ""}
              onChange={(e) => movePhase(e.target.value as PhaseId | "")}
              disabled={busy}
              aria-label="Move to phase"
              className="rounded-lg glass-field px-2 py-1 text-xs text-white/70 outline-none disabled:opacity-40"
            >
              <option value="">Unassigned</option>
              {PHASES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <DeleteExerciseButton sessionId={sessionId} exerciseId={item.id} />
          </div>
        )}
      </div>
      {moments && isOpen && <MomentsBlock momentsItem={item} sources={sources.filter((s) => s.id !== discoveryId)} />}
    </li>
  );
}

// "+ Evidence" and "+ Agreement" for a live phase.
export function AddFacilitatorItems({ discoveryId, phase, sources }: { discoveryId: string; phase: Phase; sources: Source[] }) {
  const [mode, setMode] = useState<"evidence" | "agreed" | "hold" | null>(null);
  const available = sources.filter((s) => s.id !== discoveryId);

  if (mode === "evidence") {
    return (
      <form action={async (fd) => { await createMomentsItem(fd); setMode(null); }} className="flex flex-wrap items-center gap-2 rounded-xl glass-still px-4 py-3">
        <input type="hidden" name="discovery_id" value={discoveryId} />
        <input type="hidden" name="phase" value={phase.id} />
        {available.length === 0 ? (
          <p className="text-sm text-white/50">No other discovery found for this client yet.</p>
        ) : (
          <>
            <label htmlFor={`evidence-source-${phase.id}-${discoveryId}`} className="text-sm text-white/60">
              Show answers from
            </label>
            <select id={`evidence-source-${phase.id}-${discoveryId}`} name="source_discovery_id" className="rounded-xl glass-field px-3 py-2 text-sm text-white outline-none">
              {available.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <SubmitButton className="rounded-xl glass-btn px-4 py-2 text-sm font-medium">Add evidence</SubmitButton>
          </>
        )}
        <button type="button" onClick={() => setMode(null)} className="text-sm text-white/50 hover:text-white">
          Cancel
        </button>
      </form>
    );
  }
  if (mode === "hold") {
    return (
      <form action={async (fd) => { await createHoldItem(fd); setMode(null); }} className="flex flex-wrap items-center gap-2 rounded-xl glass-still px-4 py-3">
        <input type="hidden" name="discovery_id" value={discoveryId} />
        <input type="hidden" name="phase" value={phase.id} />
        <label htmlFor={`hold-text-${phase.id}-${discoveryId}`} className="text-sm text-white/60">
          What should phones say while they wait?
        </label>
        <input
          id={`hold-text-${phase.id}-${discoveryId}`}
          name="text"
          defaultValue="Thanks. Let's wait for the room to finish, then we'll talk it through."
          className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
        />
        <SubmitButton className="rounded-xl glass-btn px-4 py-2 text-sm font-medium">Add hold screen</SubmitButton>
        <button type="button" onClick={() => setMode(null)} className="text-sm text-white/50 hover:text-white">
          Cancel
        </button>
      </form>
    );
  }
  if (mode === "agreed") {
    return (
      <form action={async (fd) => { await createAgreedItem(fd); setMode(null); }} className="flex flex-wrap items-center gap-2 rounded-xl glass-still px-4 py-3">
        <input type="hidden" name="discovery_id" value={discoveryId} />
        <input type="hidden" name="phase" value={phase.id} />
        <label htmlFor={`agreed-text-${phase.id}-${discoveryId}`} className="text-sm text-white/60">
          What is the room agreeing?
        </label>
        <input
          id={`agreed-text-${phase.id}-${discoveryId}`}
          name="text"
          required
          placeholder="e.g. Who EDGE serves first"
          className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
        />
        <SubmitButton className="rounded-xl glass-btn px-4 py-2 text-sm font-medium">Add agreement</SubmitButton>
        <button type="button" onClick={() => setMode(null)} className="text-sm text-white/50 hover:text-white">
          Cancel
        </button>
      </form>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setMode("evidence")} className="self-start rounded-xl border border-dashed border-white/25 px-4 py-2 text-sm text-white/70 hover:text-white">
        + Evidence
      </button>
      <button type="button" onClick={() => setMode("agreed")} className="self-start rounded-xl border border-dashed border-white/25 px-4 py-2 text-sm text-white/70 hover:text-white">
        + Agreement
      </button>
      <button type="button" onClick={() => setMode("hold")} className="self-start rounded-xl border border-dashed border-white/25 px-4 py-2 text-sm text-white/70 hover:text-white">
        + Hold screen
      </button>
    </div>
  );
}
