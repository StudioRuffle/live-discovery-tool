"use client";

import { SeatGrid } from "@/components/discovery/seat-icons";
import { splitLabel } from "@/components/discovery/option-label";
import { seatColor, seatCountsFromAverages, seatLayout, seatOwners } from "@/lib/seats";
import type { PeopleRow } from "@/lib/live/people";
import type { PointAllocationConfig } from "@/lib/types";

// The room screen for seats: the average of everyone's rooms as one cinema, built up from the front by the
// biggest audience first, with each audience's average and, where the room disagrees most, how far apart people were.
export function SeatsRoom({ config, rows }: { config: PointAllocationConfig; rows: PeopleRow[] }) {
  const layout = seatLayout(config.totalPoints);
  if (!layout) return null;
  const given = rows
    .map((r) => (r.payload as { allocations?: { itemId?: string; points?: number }[] }).allocations)
    .filter((a): a is { itemId?: string; points?: number }[] => Array.isArray(a));
  if (given.length === 0) return <p className="text-center text-2xl text-white/40">No rooms yet.</p>;

  const per = config.items.map((item) => given.map((a) => Number(a.find((x) => x.itemId === item.id)?.points) || 0));
  const avg = per.map((p) => p.reduce((a, b) => a + b, 0) / p.length);
  const lines = config.items.map((item, i) => ({ item, i, avg: avg[i], min: Math.min(...per[i]), max: Math.max(...per[i]) })).sort((a, b) => b.avg - a.avg);
  const counts = seatCountsFromAverages(lines.map((l) => l.avg), layout.count, layout.unit);
  const owners = seatOwners(counts, layout.count);
  const colors = lines.map((l) => seatColor(l.i));
  // The two audiences the room disagrees about most, if the gap is big enough to matter.
  const splitAt = new Set(
    lines
      .map((l, k) => ({ k, gap: l.max - l.min }))
      .filter((x) => x.gap >= layout.unit * 3)
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 2)
      .map((x) => x.k)
  );
  // The leaders are the three audiences with the most seats (ties with the third count too); the rest recede.
  const cutoff = lines[Math.min(2, lines.length - 1)].avg;
  const isLeader = (k: number) => lines[k].avg > 0 && lines[k].avg >= cutoff;
  const top = lines[0].avg || 1;
  const leaders = lines.filter((_, k) => isLeader(k));
  const leaderPoints = leaders.reduce((sum, l) => sum + Math.round(l.avg), 0);
  const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
  const count = words[leaders.length] ?? String(leaders.length);

  return (
    <div data-wide className="grid items-center gap-10 rounded-3xl bg-black/20 p-8 lg:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col gap-6">
        {leaders.length > 0 && (
          <div>
            <p className="text-5xl font-light leading-tight text-white">
              {count} {leaders.length === 1 ? "audience fills" : "audiences fill"} <span className="text-brand">{leaderPoints}</span> of the {config.totalPoints} places
            </p>
            <p className="mt-2 text-2xl leading-snug text-white/65">{leaders.map((l) => splitLabel(l.item.label).title).join(" · ")}</p>
          </div>
        )}
        <div className="mb-1 rounded-xl bg-white/[0.06] py-2 text-center text-sm font-medium uppercase tracking-[0.5em] text-white/40">Stage</div>
        <SeatGrid owners={owners} colors={colors} columns={layout.columns} gap="gap-2.5" />
        <p className="text-center text-lg text-white/55">
          The average room across {given.length} {given.length === 1 ? "person" : "people"}. Each seat is {layout.unit} of the {config.totalPoints} places.
        </p>
      </div>
      <ol className="flex flex-col gap-2.5">
        {lines.map((l, k) => {
          const { title, detail } = splitLabel(l.item.label);
          const leader = isLeader(k);
          return (
            <li key={l.item.id}>
              {k > 0 && !leader && isLeader(k - 1) && (
                <p className="mb-2 mt-3 text-sm font-medium uppercase tracking-[0.3em] text-white/40">Fewer seats</p>
              )}
              <div
                className={`flex items-center gap-5 rounded-2xl px-5 ${
                  k === 0
                    ? "border border-brand/40 bg-brand/10 py-4 shadow-[0_0_40px_-12px_var(--color-brand)]"
                    : leader
                      ? "border border-white/10 bg-white/[0.06] py-3.5"
                      : "py-2"
                }`}
              >
                <span aria-hidden="true" className={`w-6 shrink-0 text-center tabular-nums ${leader ? "text-2xl text-white/55" : "text-lg text-white/30"}`}>{k + 1}</span>
                <span aria-hidden="true" className={`shrink-0 rounded-full ${leader ? "h-5 w-5" : "h-3.5 w-3.5"}`} style={{ background: colors[k], opacity: leader ? 1 : 0.65 }} />
                <div className="min-w-0 flex-1">
                  <p className={`leading-snug ${leader ? "text-3xl font-medium text-white" : "text-xl text-white/65"}`}>{title}</p>
                  {detail && <p className={`leading-snug ${leader ? "mt-0.5 text-xl text-white/70" : "text-base text-white/45"}`}>{detail}</p>}
                  {splitAt.has(k) && <p className={`mt-0.5 text-brand ${leader ? "text-lg" : "text-base"}`}>Split: people gave {l.min} to {l.max}</p>}
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(2, (l.avg / top) * 100)}%`, background: colors[k], opacity: leader ? 1 : 0.5 }} />
                  </div>
                </div>
                <p className={`shrink-0 tabular-nums ${leader ? "text-6xl font-light text-white" : "text-3xl font-light text-white/55"}`}>{Math.round(l.avg)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
