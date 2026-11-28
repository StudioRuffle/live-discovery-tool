"use client";

import { useEffect, useState } from "react";
import type { SacredCowItem } from "@/lib/types";
import { responseCount } from "@/lib/plural";

interface SacredCowsResultsResponse {
  counts: Record<string, { keep: number; flexible: number; kill: number }>;
  total: number;
  // Distinct people - `total` counts verdict rows (items x people).
  respondents: number;
}

const POLL_INTERVAL_MS = 3000;

const VERDICT_COLORS: Record<"keep" | "flexible" | "kill", string> = {
  keep: "bg-green-500",
  flexible: "bg-yellow-500",
  kill: "bg-red-500",
};

export function SacredCowsPanel({
  exerciseId,
  items,
}: {
  exerciseId: string;
  items: SacredCowItem[];
}) {
  const [results, setResults] = useState<SacredCowsResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/sacred-cows-results/${exerciseId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as SacredCowsResultsResponse;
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
      {items.map((item) => {
        const c = results?.counts[item.id] ?? { keep: 0, flexible: 0, kill: 0 };
        const total = c.keep + c.flexible + c.kill;

        return (
          <div key={item.id} className="flex flex-col gap-2 rounded-lg bg-black/20 p-4">
            <p className="text-xl font-medium leading-snug">{item.label}</p>
            <div className="flex h-8 w-full overflow-hidden rounded-xl bg-white/[0.06] text-sm font-semibold">
              {(["keep", "flexible", "kill"] as const).map((verdict) => {
                const count = c[verdict];
                const pct = total ? Math.round((count / total) * 100) : 0;
                if (pct === 0) return null;
                return (
                  <div
                    key={verdict}
                    className={`flex items-center justify-center transition-all duration-500 ${VERDICT_COLORS[verdict]}`}
                    style={{ width: `${pct}%` }}
                  >
                    {count > 0 && count}
                  </div>
                );
              })}
            </div>
            <div className="flex gap-4 text-xs text-white/50">
              <span>🟢 Keep {c.keep}</span>
              <span>🟡 Flexible {c.flexible}</span>
              <span>🔴 Kill {c.kill}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
