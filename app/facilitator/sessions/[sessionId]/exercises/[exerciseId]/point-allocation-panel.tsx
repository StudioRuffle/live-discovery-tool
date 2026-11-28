"use client";

import { useEffect, useState } from "react";
import type { PointAllocationConfig } from "@/lib/types";
import { responseCount } from "@/lib/plural";
import { ScorecardCard } from "@/components/discovery/scorecard-card";

interface TotalsResponse {
  totals: Record<string, number>;
  respondents: number;
}

const POLL_INTERVAL_MS = 3000;

export function PointAllocationPanel({
  exerciseId,
  config,
}: {
  exerciseId: string;
  config: PointAllocationConfig;
}) {
  const [results, setResults] = useState<TotalsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/point-allocation-results/${exerciseId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as TotalsResponse;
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

  const totals = results?.totals ?? {};
  const maxTotal = Math.max(1, ...config.items.map((item) => totals[item.id] ?? 0));
  const ranked = [...config.items].sort((a, b) => (totals[b.id] ?? 0) - (totals[a.id] ?? 0));

  if (config.display === "scorecard") {
    // The room's card: everyone's cards averaged into one.
    const respondents = Math.max(1, results?.respondents ?? 0);
    const averages: Record<string, number> = {};
    for (const item of config.items) averages[item.id] = (totals[item.id] ?? 0) / respondents;
    return (
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-6">
        <p className="text-lg text-white/60">{responseCount(results?.respondents ?? 0)} · the room&apos;s card, everyone averaged</p>
        <ScorecardCard
          items={config.items}
          values={averages}
          total={config.totalPoints}
          cap={Math.ceil(config.totalPoints / 2)}
          name={config.cardTitle || "Scorecard"}
          edition={config.cardSubtitle}
          big
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <p className="text-lg text-white/60">{responseCount(results?.respondents ?? 0)}</p>

      <div className="flex flex-col gap-4">
        {ranked.map((item) => {
          const total = totals[item.id] ?? 0;
          const widthPct = Math.round((total / maxTotal) * 100);

          return (
            <div key={item.id} className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 text-lg font-medium leading-snug">{item.label}</div>
                <div className="h-10 w-full overflow-hidden rounded-xl bg-white/[0.06]">
                  <div
                    className="flex h-full items-center justify-end bg-brand pr-3 text-lg font-semibold text-white transition-all duration-500"
                    style={{ width: `${widthPct}%` }}
                  >
                    {total > 0 && total}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
