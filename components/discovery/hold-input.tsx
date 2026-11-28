"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { submitWithRetry } from "@/lib/submit-with-retry";
import { NavButtons } from "./nav-buttons";
import { PauseMark } from "./pause-mark";
import type { Exercise, QuestionItemConfig } from "@/lib/types";

const POLL_MS = 2500;

// A hold screen: the room waits here until the facilitator releases it from the big screen. Reaching it
// leaves a quiet "arrived" mark so the facilitator can see how many are waiting; Continue only works once
// the room is released.
export function HoldInput({
  supabase,
  exercise,
  attendeeId,
  onDone,
  onBack,
  backHidden,
  isLast,
}: {
  supabase: SupabaseClient;
  exercise: Exercise;
  attendeeId: string;
  onDone: () => void;
  onBack: () => void;
  backHidden: boolean;
  isLast: boolean;
}) {
  const [released, setReleased] = useState(exercise.reveal_state === "revealed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const arrived = useRef(false);

  useEffect(() => {
    if (arrived.current || !attendeeId) return;
    arrived.current = true;
    // Already left a mark on an earlier visit? The insert just fails quietly.
    submitWithRetry(supabase, "responses", {
      exercise_id: exercise.id,
      attendee_id: attendeeId,
      payload: { kind: "hold", itemId: "arrived", text: "(waiting)" },
    }).catch(() => {});
  }, [supabase, exercise.id, attendeeId]);

  useEffect(() => {
    if (released) return;
    let cancelled = false;
    async function check() {
      const { data } = await supabase.from("exercises").select("reveal_state").eq("id", exercise.id).single();
      if (!cancelled && data?.reveal_state === "revealed") setReleased(true);
    }
    check();
    const id = setInterval(check, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [supabase, exercise.id, released]);

  async function carryOn() {
    if (!released) return;
    setBusy(true);
    setError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: exercise.id,
        attendee_id: attendeeId,
        payload: { kind: "hold", text: "(continued)" },
      });
      onDone();
    } catch {
      setError("Couldn't continue — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-6 text-center">
      <PauseMark className="h-40 w-40" />
      <h2 className="headline text-balance text-[1.5rem] leading-snug text-white sm:text-[1.9rem]">{(exercise.config as QuestionItemConfig).text}</h2>
      <div className="flex flex-col items-center gap-2.5" role="status" aria-live="polite">
        {released ? (
          <p className="text-lg font-medium text-brand">Ready when you are</p>
        ) : (
          <>
            <span className="flex gap-1.5" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-pulse rounded-full bg-brand motion-reduce:animate-none" style={{ animationDelay: `${i * 0.25}s` }} />
              ))}
            </span>
            <p className="text-base text-white/60">We&apos;ll carry on together shortly.</p>
          </>
        )}
      </div>
      {error && <p className="text-sm text-red-300">{error}</p>}
      <NavButtons
        onBack={onBack}
        backHidden={backHidden}
        backDisabled={busy}
        onNext={carryOn}
        nextDisabled={busy || !released}
        nextReady={released}
        nextLabel={busy ? "Saving…" : released ? (isLast ? "Finish" : "Next question") : "Waiting…"}
      />
    </div>
  );
}
