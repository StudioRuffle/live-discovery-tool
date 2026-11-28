"use client";

import { useState } from "react";
import type { Exercise } from "@/lib/types";
import type { Moment } from "@/lib/live/moments";
import type { LoadedMoments, MomentSelection } from "@/lib/live/moments-server";
import { saveMoments, setExtraMomentSources } from "./moments-actions";

const KIND_TAG: Record<Moment["kind"], string> = {
  clash: "Clash",
  spread: "Spread",
  reaction: "Reaction",
  voices: "Voices",
  agreement: "Agreement",
  ranking: "Ranking",
};
const MINUTES_EACH = 2.5;

// An "Evidence" item in a live discovery: pick which earlier discovery to read,
// then keep, drop and reorder the moments the finder surfaces. Present mode shows
// the kept ones at this item's place in the order.
export function MomentsBlock({
  momentsItem,
  sources,
}: {
  momentsItem: Exercise;
  sources: { id: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<LoadedMoments | null>(null);
  const [selection, setSelection] = useState<MomentSelection[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/facilitator/moments/${momentsItem.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as LoadedMoments;
      setLoaded(data);
      setSelection(data.selection);
      setSaved(false);
    } catch {
      setError("Couldn't load the moments. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const config = momentsItem.config as { sourceDiscoveryId?: string; extraSourceDiscoveryIds?: string[] };
  const extraIds = config.extraSourceDiscoveryIds ?? [];
  const labelOf = (id: string) => sources.find((s) => s.id === id)?.label ?? "Unknown source";
  const addable = sources.filter((s) => s.id !== config.sourceDiscoveryId && !extraIds.includes(s.id));
  async function changeExtras(next: string[]) {
    setBusy(true);
    setError(null);
    try {
      await setExtraMomentSources(momentsItem.id, next);
      await load();
    } catch {
      setError("Couldn't change the sources. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map((loaded?.candidates ?? []).map((c) => [c.id, c]));
  const keptCount = selection.filter((s) => s.include).length;

  function move(index: number, dir: -1 | 1) {
    setSelection((prev) => {
      const next = [...prev];
      const to = index + dir;
      if (to < 0 || to >= next.length) return prev;
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
    setSaved(false);
  }
  function toggle(index: number) {
    setSelection((prev) => prev.map((s, i) => (i === index ? { ...s, include: !s.include } : s)));
    setSaved(false);
  }
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await saveMoments(momentsItem.id, selection);
      setSaved(true);
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl glass-still px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white/80">Evidence</p>
          <p className="truncate text-sm text-white/50">
            {loaded?.sourceName ? `From ${loaded.sourceName}` : "Shown in Present at this point, before the next item"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next && !loaded) void load();
          }}
          className="rounded-xl glass px-4 py-2 text-sm font-medium text-white"
        >
          {open ? "Close" : "Prepare"}
        </button>
      </div>

      {open && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/40">Pulling moments from</p>
            <ul className="flex flex-col gap-1 text-sm text-white/75">
              {config.sourceDiscoveryId && <li>{labelOf(config.sourceDiscoveryId)}</li>}
              {extraIds.map((id) => (
                <li key={id} className="flex items-center justify-between gap-3">
                  <span>{labelOf(id)}</span>
                  <button type="button" disabled={busy} onClick={() => changeExtras(extraIds.filter((x) => x !== id))} className="text-xs text-white/45 hover:text-red-300 disabled:opacity-40">
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {addable.length > 0 && (
              <select
                id={`extra-source-${momentsItem.id}`}
                aria-label="Add another source"
                value=""
                disabled={busy}
                onChange={(e) => e.target.value && changeExtras([...extraIds, e.target.value])}
                className="self-start rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
              >
                <option value="">Add another source…</option>
                {addable.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          {busy && !loaded && <p className="text-sm text-white/50">Looking through the answers…</p>}
          {error && <p className="text-sm text-red-300">{error}</p>}
          {loaded && selection.length === 0 && (
            <p className="text-sm text-white/55">
              Nothing to show yet. Moments appear once at least two people have answered the pre-discovery.
            </p>
          )}
          {loaded && selection.length > 0 && (
            <>
              <p className="text-sm text-white/55">
                {keptCount} kept, about {Math.round(keptCount * MINUTES_EACH)} min. Names stay hidden in the room unless you switch them on per moment.
              </p>
              <ul className="flex flex-col">
                {selection.map((s, i) => {
                  const m = byId.get(s.id);
                  if (!m) return null;
                  return (
                    <li key={s.id} className="flex items-start gap-3 border-t border-white/10 py-3 first:border-t-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={s.include}
                        aria-label={s.include ? "Kept" : "Dropped"}
                        onClick={() => toggle(i)}
                        className={`mt-0.5 h-6 w-10 shrink-0 rounded-lg border-2 p-0.5 text-left transition ${
                          s.include ? "border-ink bg-brand" : "border-white/25 bg-white/5"
                        }`}
                      >
                        <span
                          className={`block h-4 w-4 rounded-md bg-white transition-transform ${s.include ? "translate-x-4" : ""}`}
                        />
                      </button>
                      <div className={`min-w-0 flex-1 ${s.include ? "" : "opacity-55"}`}>
                        <p className="text-sm font-medium text-white">{m.title}</p>
                        <p className="text-xs text-white/55">{m.subtitle}</p>
                      </div>
                      <span className="mt-0.5 shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-xs text-white/65">{KIND_TAG[m.kind]}</span>
                      <div className="flex shrink-0 gap-1">
                        <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="px-1 text-white/60 hover:text-brand disabled:opacity-30">
                          &uarr;
                        </button>
                        <button type="button" onClick={() => move(i, 1)} disabled={i === selection.length - 1} aria-label="Move down" className="px-1 text-white/60 hover:text-brand disabled:opacity-30">
                          &darr;
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={save} disabled={busy} className="rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50">
                  {saved ? "Saved" : "Save list"}
                </button>
                <button type="button" onClick={load} disabled={busy} className="text-sm text-white/55 hover:text-white">
                  Refresh from latest answers
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
