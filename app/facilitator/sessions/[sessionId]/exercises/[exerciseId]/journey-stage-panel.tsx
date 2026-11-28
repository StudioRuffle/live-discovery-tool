"use client";

import { ReactionIcon } from "@/components/reaction-icon";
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
  upLabel,
  downLabel,
}: {
  exerciseId: string;
  stages: StageItem[];
  upLabel?: string;
  downLabel?: string;
}) {
  const [results, setResults] = useState<StageResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(
          `/api/facilitator/journey-stage-results/${exerciseId}`,
          { cache: "no-store" },
        );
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
      {(upLabel || downLabel) && (
        <div className="flex items-center justify-between text-sm text-white/70">
          <span className="flex items-center gap-1.5">
            <ReactionIcon direction="up" className="-my-1 h-7 w-7" />
            {upLabel}
          </span>
          <span className="flex items-center gap-1.5">
            {downLabel}
            <ReactionIcon direction="down" className="-my-1 h-7 w-7" />
          </span>
        </div>
      )}
      {stages.map((stage) => {
        const c = results?.counts[stage.id] ?? { up: 0, down: 0 };
        const total = c.up + c.down;
        const upPct = total ? Math.round((c.up / total) * 100) : 50;
        const notes =
          results?.notes.filter((n) => n.stageId === stage.id) ?? [];

        return (
          <div
            key={stage.id}
            className="flex flex-col gap-2 rounded-lg bg-black/20 p-4"
          >
            <p className="text-xl font-medium leading-snug">{stage.label}</p>
            <div className="flex h-10 w-full overflow-hidden rounded-xl bg-white/[0.06] text-lg font-semibold">
              <div
                className="flex items-center justify-end bg-green-500 pr-3 transition-all duration-500"
                style={{ width: `${upPct}%` }}
              >
                {c.up > 0 && (
                  <span className="flex items-center gap-1.5">
                    <ReactionIcon direction="up" className="-my-1.5 h-9 w-9" />
                    {c.up}
                  </span>
                )}
              </div>
              <div
                className="flex items-center justify-start bg-red-500 pl-3 transition-all duration-500"
                style={{ width: `${100 - upPct}%` }}
              >
                {c.down > 0 && (
                  <span className="flex items-center gap-1.5">
                    <ReactionIcon direction="down" className="-my-1.5 h-9 w-9" />
                    {c.down}
                  </span>
                )}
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
