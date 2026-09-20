"use client";

import { useEffect, useState } from "react";
import type { QuestionItemConfig, QuestionItemResponsePayload } from "@/lib/types";

interface RespondentAnswer {
  attendeeId: string;
  attendeeName: string;
  answer: QuestionItemResponsePayload;
  submittedAt: string;
}

interface QuestionResultsResponse {
  responses: RespondentAnswer[];
  respondents: number;
}

const POLL_INTERVAL_MS = 3000;

// Results view for a single `type: "question"` exercise - respondent-major
// (one card per person), same shape as the old bundled QuestionnairePanel
// but for just this one question, since questions are now their own row.
export function QuestionResultPanel({
  exerciseId,
  config,
}: {
  exerciseId: string;
  config: QuestionItemConfig;
}) {
  const [results, setResults] = useState<QuestionResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/facilitator/question-results/${exerciseId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as QuestionResultsResponse;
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
      <div>
        <p className="text-lg text-white/60">
          {results?.respondents ?? 0} {results?.respondents === 1 ? "response" : "responses"}
        </p>
        <p className="mt-2 font-display text-2xl">{config.text}</p>
        {config.help && <p className="text-sm text-white/50">{config.help}</p>}
      </div>

      <div className="flex flex-col gap-4">
        {results?.responses.map((r) => (
          <div key={r.attendeeId} className="rounded-lg bg-black/20 p-5">
            <p className="mb-1 font-display text-2xl text-brand">{r.attendeeName}</p>
            <p className="text-lg">{r.answer.text}</p>
          </div>
        ))}
        {results && results.responses.length === 0 && (
          <p className="text-white/50">No responses yet.</p>
        )}
      </div>
    </div>
  );
}
