"use client";

import { useEffect, useState } from "react";
import type { Swatch } from "@/lib/types";
import { responseCount } from "@/lib/plural";

interface ColourResultsResponse {
  counts: Record<string, { right: number; wrong: number }>;
  respondents: number;
}

const POLL_INTERVAL_MS = 3000;

export function ColourReactionPanel({
  exerciseId,
  swatches,
}: {
  exerciseId: string;
  swatches: Swatch[];
}) {
  const [results, setResults] = useState<ColourResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/colour-reaction-results/${exerciseId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as ColourResultsResponse;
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
      <p className="text-lg text-white/60">{responseCount(results?.respondents ?? 0)}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {swatches.map((swatch) => {
          const c = results?.counts[swatch.id] ?? { right: 0, wrong: 0 };
          return (
            <div key={swatch.id} className="flex flex-col gap-2 rounded-lg bg-black/20 p-3">
              <div className="aspect-video w-full rounded-md" style={{ backgroundColor: swatch.hex }} />
              {swatch.label && <p className="text-sm text-white/60">{swatch.label}</p>}
              <p className="text-sm">
                <span className="font-semibold text-green-400">{c.right} right</span>
                {" / "}
                <span className="font-semibold text-red-400">{c.wrong} wrong</span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
