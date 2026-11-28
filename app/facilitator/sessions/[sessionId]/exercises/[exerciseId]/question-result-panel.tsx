"use client";

import { useEffect, useState } from "react";
import type { QuestionItemConfig, QuestionItemResponsePayload } from "@/lib/types";
import { usePresent } from "@/components/live/present";
import { useShowNames } from "@/components/live/live-people";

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
  const { present } = usePresent();
  const showNames = useShowNames();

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

  if (present) return <PresentResults config={config} results={results} showNames={showNames} />;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <p className="text-lg text-white/60">
          {results?.respondents ?? 0} {results?.respondents === 1 ? "response" : "responses"}
        </p>
        <p className="mt-2 text-xl font-medium leading-snug">{config.text}</p>
        {config.help && <p className="text-sm text-white/50">{config.help}</p>}
      </div>

      <div className="flex flex-col gap-4">
        {results?.responses.map((r) => (
          <div key={r.attendeeId} className="rounded-lg bg-black/20 p-5">
            <p className="mb-1 headline text-2xl text-brand">{r.attendeeName}</p>
            {r.answer.audio ? (
              <div className="flex flex-col gap-2">
                <audio controls preload="none" src={r.answer.audio.url} className="h-10 w-full max-w-md" />
                {r.answer.text && r.answer.text !== "(voice note)" && <p className="text-lg">{r.answer.text}</p>}
              </div>
            ) : (
              <p className="text-lg">{r.answer.text}</p>
            )}
          </div>
        ))}
        {results && results.responses.length === 0 && (
          <p className="text-white/50">No responses yet.</p>
        )}
      </div>
    </div>
  );
}

// The big-screen version: the question on top, then either how the room spread across a
// scale, or each answer as a card you can read from the back of the room.
function PresentResults({ config, results, showNames }: { config: QuestionItemConfig; results: QuestionResultsResponse | null; showNames: boolean }) {
  const responses = results?.responses ?? [];
  const heading = (
    <div className="flex flex-col items-center gap-3 text-center">
      <p className="headline mx-auto max-w-4xl text-balance text-4xl leading-snug text-white">{config.text}</p>
      <p className="text-xl text-white/50">
        {responses.length} {responses.length === 1 ? "response" : "responses"}
      </p>
    </div>
  );

  if (config.kind === "scale") {
    const max = config.scaleMax ?? 5;
    const values = Array.from({ length: max }, (_, i) => i + 1);
    const numeric = responses.map((r) => ({ name: r.attendeeName, value: Number(r.answer.value ?? r.answer.text) })).filter((r) => Number.isFinite(r.value));
    const byValue = values.map((v) => numeric.filter((r) => r.value === v));
    const tallest = Math.max(1, ...byValue.map((g) => g.length));
    const mean = numeric.length ? numeric.reduce((a, r) => a + r.value, 0) / numeric.length : null;
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-10">
        {heading}
        {mean !== null && (
          <p className="flex items-baseline justify-center gap-4 text-white">
            <span className="text-8xl font-light tabular-nums text-brand">{mean.toFixed(1)}</span>
            <span className="whitespace-nowrap text-2xl text-white/50">average out of {max}</span>
          </p>
        )}
        <div className="flex flex-col gap-3">
          <div className="grid items-end gap-4" style={{ gridTemplateColumns: `repeat(${max}, minmax(0, 1fr))`, height: 220 }}>
            {byValue.map((group, i) => (
              <div key={values[i]} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="text-4xl font-light tabular-nums text-white">{group.length > 0 ? group.length : ""}</span>
                <div
                  className={`w-full rounded-t-xl transition-[height] duration-500 ${group.length > 0 ? "bg-brand" : "bg-white/10"}`}
                  style={{ height: group.length > 0 ? `${(group.length / tallest) * 150}px` : 6 }}
                />
              </div>
            ))}
          </div>
          <div className="grid gap-4 border-t border-white/20 pt-3" style={{ gridTemplateColumns: `repeat(${max}, minmax(0, 1fr))` }}>
            {values.map((v, i) => (
              <div key={v} className="flex flex-col items-center gap-1 text-center">
                <span className="text-3xl tabular-nums text-white/85">{v}</span>
                {showNames && byValue[i].map((r) => <span key={r.name} className="max-w-full truncate text-base text-white/55">{r.name}</span>)}
              </div>
            ))}
          </div>
          <div className="flex justify-between gap-6 text-xl text-white/60">
            <span>{config.minLabel ?? "1"}</span>
            <span className="text-right">{config.maxLabel ?? String(max)}</span>
          </div>
        </div>
      </div>
    );
  }

  const big = responses.length <= 4;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10">
      {heading}
      {responses.length === 0 ? (
        <p className="text-center text-2xl text-white/40">No answers yet.</p>
      ) : (
        <ul className={`grid gap-5 ${responses.length === 1 ? "mx-auto max-w-3xl" : "sm:grid-cols-2"}`}>
          {responses.map((r) => (
            <li key={r.attendeeId} className="flex flex-col gap-3 rounded-3xl glass-still px-7 py-6">
              {r.answer.audio ? (
                <audio controls preload="none" src={r.answer.audio.url} className="h-10 w-full" />
              ) : null}
              {(!r.answer.audio || (r.answer.text && r.answer.text !== "(voice note)")) && (
                <p className={`text-balance leading-snug text-white ${big ? "text-3xl" : "text-2xl"}`}>{r.answer.text}</p>
              )}
              {showNames && <p className="text-lg text-brand">{r.attendeeName}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
