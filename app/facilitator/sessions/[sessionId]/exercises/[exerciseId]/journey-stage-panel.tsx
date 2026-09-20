"use client";

import { useEffect, useState } from "react";
import type { StageItem } from "@/lib/types";

interface StageResultsResponse {
  counts: Record<string, { up: number; down: number }>;
  notes: { stageId: string; note: string; submittedAt: string }[];
  total: number;
}

const POLL_INTERVAL_MS = 3000;

export function JourneyStagePanel({
  exerciseId,
  stages,
}: {
  exerciseId: string;
  stages: StageItem[];
}) {
  const [results, setResults] = useState<StageResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/journey-stage-results/${exerciseId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as StageResultsResponse;
        if (!cancelled) setResults(data);
      } catch {
        // transient blip - next poll tick retries
      }
    }

    poll();
    const id = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [exerciseId]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {stages.map((stage) => {
        const c = results?.counts[stage.id] ?? { up: 0, down: 0 };
        const total = c.up + c.down;
        const upPct = total ? Math.round((c.up / total) * 100) : 50;
        const notes = results?.notes.filter((n) => n.stageId === stage.id) ?? [];

        return (
          <div key={stage.id} className="flex flex-col gap-2 rounded-lg bg-black/20 p-4">
            <p className="font-display text-2xl">{stage.label}</p>
            <div className="flex h-10 w-full overflow-hidden rounded-lg bg-ink-light text-lg font-semibold">
              <div
                className="flex items-center justify-end bg-green-500 pr-3 transition-all duration-500"
                style={{ width: `${upPct}%` }}
              >
                {c.up > 0 && `👍 ${c.up}`}
              </div>
              <div
                className="flex items-center justify-start bg-red-500 pl-3 transition-all duration-500"
                style={{ width: `${100 - upPct}%` }}
              >
                {c.down > 0 && `👎 ${c.down}`}
              </div>
            </div>
            {notes.map((n, i) => (
              <p key={i} className="text-sm text-white/70">
                {n.note}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}
