"use client";

import { useEffect, useState } from "react";
import { ImageLightbox } from "@/components/image-lightbox";
import { isHttpUrl } from "@/lib/links";
import type { AttendeeReference } from "@/lib/types";

interface RespondentReferences {
  attendeeId: string;
  attendeeName: string;
  references: AttendeeReference[];
  submittedAt: string;
}

interface ReferencesResultsResponse {
  responses: RespondentReferences[];
  respondents: number;
}

const POLL_INTERVAL_MS = 3000;

export function AttendeeReferencesPanel({ exerciseId }: { exerciseId: string }) {
  const [results, setResults] = useState<ReferencesResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/attendee-references-results/${exerciseId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as ReferencesResultsResponse;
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
      <p className="text-lg text-white/60">
        {results?.respondents ?? 0} {results?.respondents === 1 ? "response" : "responses"}
      </p>

      <div className="flex flex-col gap-6">
        {results?.responses.map((r) => (
          <div key={r.attendeeId} className="rounded-lg bg-black/20 p-5">
            <p className="mb-3 headline text-2xl text-brand">{r.attendeeName}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {r.references.length === 0 && <p className="text-sm text-white/50">Skipped</p>}
              {r.references.map((ref, i) => (
                <div key={i} className="flex flex-col gap-2">
                  {ref.name && <p className="text-lg font-medium">{ref.name}</p>}
                  {ref.url && <ImageLightbox src={ref.url} caption={ref.why} />}
                  {ref.link && isHttpUrl(ref.link) && (
                    <a
                      href={ref.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all rounded-lg border border-line px-3 py-2 text-sm text-brand underline"
                    >
                      {new URL(ref.link).hostname.replace(/^www\./, "")}
                    </a>
                  )}
                  {/* Answered by voice - same "(voice note)" placeholder-text
                      convention as a text question's allowAudio answer. */}
                  {ref.audio && <audio controls preload="none" src={ref.audio.url} className="h-9 w-full" />}
                  {ref.why && ref.why !== "(voice note)" && <p className="text-sm text-white/70">{ref.why}</p>}
                </div>
              ))}
            </div>
          </div>
        ))}
        {results && results.responses.length === 0 && <p className="text-white/50">No responses yet.</p>}
      </div>
    </div>
  );
}
