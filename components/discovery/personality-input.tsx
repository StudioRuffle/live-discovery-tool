"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { submitWithRetry } from "@/lib/submit-with-retry";
import { NavButtons } from "./nav-buttons";
import type { Profile } from "@/lib/personality";
import type { Exercise } from "@/lib/types";

// "Is this EDGE?": the profile built from the pre-discovery, one dial per word pair. Each dial starts where
// the pre-discovery put it, with a dashed marker left there. Move any that feel wrong, add a trait that's
// missing, or say it looks right. Saves one answer with the dial settings and the added trait.
export function PersonalityInput({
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
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [values, setValues] = useState<Record<string, number>>({});
  const [added, setAdded] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/personality/${exercise.id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { profile: Profile }) => {
        if (cancelled) return;
        setProfile(d.profile);
        setValues(Object.fromEntries(d.profile.pairs.map((p) => [p.id, p.rightPct])));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [exercise.id]);

  const changed = profile ? profile.pairs.some((p) => Math.abs((values[p.id] ?? p.rightPct) - p.rightPct) >= 5) : false;
  const same = !changed && !added.trim();

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await submitWithRetry(supabase, "responses", {
        exercise_id: exercise.id,
        attendee_id: attendeeId,
        payload: { kind: "personality", text: "(profile)", values, same, ...(added.trim() ? { added: added.trim().slice(0, 40) } : {}) },
      });
      onDone();
    } catch {
      setError("Couldn't save — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="text-white/60">The profile isn&apos;t ready yet, so carry on.</p>;
  if (!profile) return <p className="text-white/50">Loading…</p>;

  return (
    <div className="flex w-full flex-col gap-4 text-left">
      <p className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[0.95rem] leading-snug text-white/85">{profile.summary}</p>
      <p className="text-sm text-white/55">The dashed circle is where the pre-discovery put each one.</p>

      {profile.pairs.map((p) => {
        const v = values[p.id] ?? p.rightPct;
        return (
          <div key={p.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 pb-4 pt-3.5">
            <div className="flex items-baseline justify-between gap-4 text-[0.95rem] font-medium text-white">
              <span>{p.left}</span>
              <span>{p.right}</span>
            </div>
            <div className="relative mt-3">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={v}
                onChange={(e) => setValues((prev) => ({ ...prev, [p.id]: Number(e.target.value) }))}
                aria-label={`${p.left} or ${p.right}`}
                style={{ "--pct": "0%" } as React.CSSProperties}
                className="dial-range dial-fine"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-dashed border-white/80"
                style={{ left: `calc(11px + (100% - 22px) * ${p.rightPct / 100})` }}
              />
            </div>
            {p.contested && <p className="mt-2.5 text-xs text-brand">The pre-discovery was split on this one</p>}
          </div>
        );
      })}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="personality-added" className="text-sm font-medium text-white/80">
          One trait we&apos;re missing <span className="font-normal text-white/45">(optional)</span>
        </label>
        <input
          id="personality-added"
          type="text"
          value={added}
          maxLength={40}
          onChange={(e) => setAdded(e.target.value)}
          placeholder="Generous"
          className="w-full glass-field rounded-2xl px-4 py-3 text-base text-white placeholder:text-white/35 outline-none"
        />
      </div>

      {error && <p className="text-sm text-red-300">{error}</p>}
      <NavButtons
        onBack={onBack}
        backHidden={backHidden}
        backDisabled={busy}
        onNext={submit}
        nextDisabled={busy}
        nextLabel={busy ? "Saving…" : same ? "Looks right" : isLast ? "Finish" : "Send my changes"}
      />
    </div>
  );
}
