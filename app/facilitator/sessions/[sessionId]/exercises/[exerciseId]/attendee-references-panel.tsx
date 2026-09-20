"use client";

import { useEffect, useState } from "react";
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
            <p className="mb-3 font-display text-2xl text-brand">{r.attendeeName}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {r.references.map((ref, i) => (
                <div key={i} className="flex flex-col gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ref.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <p className="text-sm text-white/70">{ref.why}</p>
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
