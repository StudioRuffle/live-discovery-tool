"use client";

import { useEffect, useState } from "react";
import { savePersonality } from "@/app/facilitator/sessions/[sessionId]/personality-actions";
import { usePeople } from "./live-people";
import { usePresent } from "./present";
import { CheckIcon } from "@/components/discovery/check-icon";
import type { Profile } from "@/lib/personality";
import type { Exercise, QuestionItemConfig } from "@/lib/types";

function useProfile(exerciseId: string): { profile: Profile; kept: string[] } | null {
  const [data, setData] = useState<{ profile: Profile; kept: string[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/personality/${exerciseId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setData(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);
  return data;
}

// The profile laid out so it reads at a glance: each word pair as a line between its two words (a hollow
// marker for where the pre-discovery put it, a solid one for the room now), then the feelings in the order
// the pre-discovery ranked them.
function ProfileRows({ profile, room, answered, big }: { profile: Profile; room?: number[]; answered: number; big: boolean }) {
  const heading = "text-base font-semibold uppercase tracking-[0.16em] text-white/45";
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className={heading}>How it&apos;s seen today</p>
        <p className="flex items-center gap-4 text-base text-white/55">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border-2 border-dashed border-white/80" />
            Pre-discovery
          </span>
          {room && (
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full bg-brand" />
              The room now
            </span>
          )}
        </p>
      </div>
      <ul className="flex flex-col gap-7">
        {profile.pairs.map((p, i) => {
          const roomPct = room ? Math.round(room[i]) : null;
          const lean = (pct: number) => `${Math.max(pct, 100 - pct)}% ${pct >= 50 ? p.right : p.left}`;
          const moved = roomPct !== null && Math.abs(roomPct - p.rightPct) >= 4;
          return (
            <li key={p.id} className="flex flex-col gap-3">
              <div className={`flex items-baseline justify-between gap-6 ${big ? "text-4xl" : "text-2xl"}`}>
                <span className={p.rightPct < 50 ? "font-medium text-white" : "text-white/50"}>{p.left}</span>
                <span className={p.rightPct >= 50 ? "font-medium text-white" : "text-white/50"}>{p.right}</span>
              </div>
              <div className="relative h-3.5 rounded-full bg-white/10">
                <span aria-hidden="true" className="absolute inset-y-[-3px] left-1/2 w-px bg-white/25" />
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-white/80"
                  style={{ left: `${p.rightPct}%` }}
                />
                {roomPct !== null && answered > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cream bg-brand transition-[left] duration-500"
                    style={{ left: `${roomPct}%` }}
                  />
                )}
              </div>
              <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-white/60 ${big ? "text-2xl" : "text-lg"}`}>
                <span>Pre-discovery: {lean(p.rightPct)}</span>
                {moved && roomPct !== null && <span className="text-white">Room now: {lean(roomPct)}</span>}
                {p.contested && (
                  <span className="rounded-full border border-brand/70 bg-brand/10 px-3 py-0.5 text-white">
                    Split {Math.max(p.leftCount, p.rightCount)} to {Math.min(p.leftCount, p.rightCount)}
                  </span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// What the room looks at while everyone checks the profile on their phones: the pre-discovery's picture.
export function ProfilePreview({ exerciseId }: { exerciseId: string }) {
  const data = useProfile(exerciseId);
  if (!data) return null;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 text-left">
      <p className="text-balance text-center text-3xl leading-snug text-white">{data.profile.summary}</p>
      <ProfileRows profile={data.profile} answered={0} big={false} />
    </div>
  );
}

// The room's version of the profile: the pre-discovery's picture with the room's own settings on top of it,
// and the traits people added, which the facilitator ticks to keep. The summary line is editable here too.
export function PersonalityPanel({ exercise }: { exercise: Exercise }) {
  const config = exercise.config as unknown as QuestionItemConfig;
  const data = usePeople(exercise.id);
  const profileData = useProfile(exercise.id);
  const { present } = usePresent();
  const [kept, setKept] = useState<string[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  if (!profileData) return <p className="text-center text-2xl text-white/50">Loading…</p>;
  const { profile } = profileData;
  const keptNow = kept ?? profileData.kept;
  const summaryNow = summary ?? profile.summary;

  const answers = (data?.rows ?? [])
    .map((r) => r.payload as { kind?: string; values?: Record<string, number>; added?: string })
    .filter((p) => p.kind === "personality" && p.values);
  const roomValues = profile.pairs.map((p) => {
    const vs = answers.map((a) => a.values?.[p.id]).filter((v): v is number => typeof v === "number");
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : p.rightPct;
  });

  // Traits the room added, the same word counted once however it was typed.
  const traits = new Map<string, { text: string; count: number }>();
  for (const a of answers) {
    const text = String(a.added ?? "").trim();
    if (!text) continue;
    const key = text.toLowerCase();
    traits.set(key, { text: traits.get(key)?.text ?? text, count: (traits.get(key)?.count ?? 0) + 1 });
  }
  const added = [...traits.values()].sort((a, b) => b.count - a.count);

  async function toggle(text: string) {
    const next = keptNow.includes(text) ? keptNow.filter((t) => t !== text) : [...keptNow, text];
    setKept(next);
    try {
      await savePersonality(exercise.id, { kept: next });
    } catch {
      setKept(keptNow);
    }
  }
  async function saveSummary(text: string | null) {
    setSummary(text ?? profile.summary);
    setEditing(false);
    try {
      await savePersonality(exercise.id, { summary: text });
    } catch {
      setSummary(summaryNow);
    }
  }

  const heading = "text-base font-semibold uppercase tracking-[0.16em] text-white/45";
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-7">
      <div className="flex flex-col items-center gap-3 text-center">
        <p className={`headline text-balance leading-snug text-white ${present ? "text-4xl" : "text-2xl"}`}>{config.text}</p>
        {editing ? (
          <div className="flex w-full max-w-3xl flex-col gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              aria-label="Summary line"
              className="w-full glass-field rounded-2xl px-4 py-3 text-2xl leading-snug text-white outline-none"
            />
            <div className="flex justify-center gap-5 text-base">
              <button type="button" onClick={() => saveSummary(draft)} className="rounded-xl glass-btn px-4 py-1.5 font-medium">
                Save
              </button>
              <button type="button" onClick={() => saveSummary(null)} className="text-white/55 hover:text-white">
                Use the written one
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="max-w-3xl text-balance text-3xl leading-snug text-white/90">{summaryNow}</p>
            <button
              type="button"
              onClick={() => {
                setDraft(summaryNow);
                setEditing(true);
              }}
              className="text-base text-white/40 hover:text-white"
            >
              Edit
            </button>
          </>
        )}
      </div>

      <ProfileRows profile={profile} room={roomValues} answered={answers.length} big={present} />

      <section className="flex flex-col gap-3 border-t border-white/10 pt-6">
        <p className={heading}>Traits the room added. Tap to keep</p>
        {added.length === 0 ? (
          <p className="text-xl text-white/55">{answers.length === 0 ? "No answers yet." : "No one added a trait."}</p>
        ) : (
          <ul className="flex flex-wrap gap-3">
            {added.map((t) => {
              const on = keptNow.includes(t.text);
              return (
                <li key={t.text}>
                  <button
                    type="button"
                    onClick={() => toggle(t.text)}
                    aria-pressed={on}
                    className={`rounded-full border px-5 py-2 text-2xl transition ${on ? "border-brand bg-brand/20 text-white" : "border-white/25 text-white/80 hover:border-white/50"}`}
                  >
                    {t.text}
                    {t.count > 1 && <span className="ml-2 text-lg text-white/50">×{t.count}</span>}
                    {on && <CheckIcon className="ml-2 text-brand" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
