"use client";

import { ImageLightbox } from "@/components/image-lightbox";
import { useEffect, useState } from "react";
import type { ImageItem } from "@/lib/types";
import { responseCount } from "@/lib/plural";

interface ChoiceResultsResponse {
  counts: Record<string, number>;
  notes: { imageId: string; note: string; submittedAt: string }[];
  total: number;
}

const POLL_INTERVAL_MS = 3000;

// Shared by word_to_image_bridge and typography_pairing (isGalleryChoiceType).
export function GalleryChoicePanel({
  exerciseId,
  images,
}: {
  exerciseId: string;
  images: ImageItem[];
}) {
  const [results, setResults] = useState<ChoiceResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/gallery-choice-results/${exerciseId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as ChoiceResultsResponse;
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

  const counts = results?.counts ?? {};
  const maxCount = Math.max(1, ...images.map((img) => counts[img.id] ?? 0));
  const sorted = [...images].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <p className="text-lg text-white/60">{responseCount(results?.total ?? 0)}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {sorted.map((img) => {
          const count = counts[img.id] ?? 0;
          const notes = results?.notes.filter((n) => n.imageId === img.id) ?? [];
          return (
            <div key={img.id} className="flex flex-col gap-2 rounded-lg bg-black/20 p-4">
              <ImageLightbox src={img.url} caption={img.label} />
              <div className="h-6 w-full overflow-hidden rounded-xl bg-white/[0.06]">
                <div
                  className="flex h-full items-center justify-end bg-brand pr-2 text-xs font-semibold text-white transition-all duration-500"
                  style={{ width: `${Math.round((count / maxCount) * 100)}%` }}
                >
                  {count > 0 && `${count} picked`}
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
    </div>
  );
}
