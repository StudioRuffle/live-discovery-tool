"use client";

import { useEffect, useState } from "react";
import type { CompetitiveRatingMatrixConfig } from "@/lib/types";
import { responseCount } from "@/lib/plural";

interface MatrixResultsResponse {
  averages: Record<string, number>;
  respondents: number;
}

const POLL_INTERVAL_MS = 3000;

export function CompetitiveRatingMatrixPanel({
  exerciseId,
  config,
}: {
  exerciseId: string;
  config: CompetitiveRatingMatrixConfig;
}) {
  const [results, setResults] = useState<MatrixResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/competitive-rating-matrix-results/${exerciseId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as MatrixResultsResponse;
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

  const averages = results?.averages ?? {};

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 overflow-x-auto">
      <p className="text-lg text-white/60">{responseCount(results?.respondents ?? 0)}</p>
      <table className="min-w-full border-separate border-spacing-y-2 text-left">
        <thead>
          <tr>
            <th className="px-3 text-sm font-semibold text-white/50">Trait</th>
            {config.competitors.map((c) => (
              <th key={c.id} className="px-3 text-center font-display text-lg">
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {config.traits.map((trait) => (
            <tr key={trait.id} className="bg-black/20">
              <td className="rounded-l-lg px-3 py-3 text-sm text-white/70">{trait.label}</td>
              {config.competitors.map((c) => {
                const avg = averages[`${c.id}:${trait.id}`];
                return (
                  <td key={c.id} className="px-3 py-3 text-center font-display text-2xl last:rounded-r-lg">
                    {avg ? avg.toFixed(1) : "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
