"use client";

import { useEffect, useState } from "react";
import type { GallerySortBucket, ImageItem } from "@/lib/types";

interface SortResultsResponse {
  counts: Record<string, Record<string, number>>;
  total: number;
}

const POLL_INTERVAL_MS = 3000;

// Shared by moodboard_sort and dos_and_donts (isGallerySortType).
export function GallerySortPanel({
  exerciseId,
  images,
  buckets,
}: {
  exerciseId: string;
  images: ImageItem[];
  buckets: GallerySortBucket[];
}) {
  const [results, setResults] = useState<SortResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/gallery-sort-results/${exerciseId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as SortResultsResponse;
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

  if (images.length === 0) {
    return <p className="text-white/50">No images uploaded yet.</p>;
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      {images.map((img) => {
        const imageCounts = results?.counts[img.id] ?? {};
        const total = Object.values(imageCounts).reduce((sum, n) => sum + n, 0);

        return (
          <div key={img.id} className="flex gap-6 rounded-lg bg-black/20 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.url} alt="" className="h-40 w-40 flex-shrink-0 rounded object-cover" />
            <div className="flex flex-1 flex-col gap-2">
              {img.label && <p className="text-sm text-white/60">{img.label}</p>}
              {buckets.map((bucket) => {
                const count = imageCounts[bucket.id] ?? 0;
                const pct = total ? Math.round((count / total) * 100) : 0;
                return (
                  <div key={bucket.id} className="flex items-center gap-3">
                    <span className="w-32 shrink-0 truncate text-sm text-white/60">{bucket.label}</span>
                    <div className="h-6 flex-1 overflow-hidden rounded-lg bg-ink-light">
                      <div
                        className="flex h-full items-center justify-end bg-brand pr-2 text-xs font-semibold text-white transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      >
                        {count > 0 && count}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
