"use client";

import { Radar } from "@/components/discovery/scorecard-card";
import { splitLabel } from "@/components/discovery/option-label";
import type { PeopleRow } from "@/lib/live/people";
import type { PointAllocationConfig } from "@/lib/types";

// The room's card: everyone's scorecards pulled into one. It shows the average shape, each stat ranked,
// how many people put it in their top three (the consensus signal, which says more than an average),
// and the range people gave it (where the room splits).

interface Stat {
  title: string;
  avg: number;
  min: number;
  max: number;
  top3: number;
}

export function ScorecardMaster({ config, rows }: { config: PointAllocationConfig; rows: PeopleRow[] }) {
  const cards: number[][] = [];
  for (const row of rows) {
    const list = (row.payload as { allocations?: { itemId?: string; points?: number }[] }).allocations;
    if (!Array.isArray(list)) continue;
    cards.push(config.items.map((item) => Number(list.find((a) => a.itemId === item.id)?.points) || 0));
  }
  if (cards.length === 0) return <p className="text-center text-2xl text-white/40">No cards yet.</p>;

  const n = cards.length;
  const titles = config.items.map((i) => splitLabel(i.label).title);
  // Each person's top three stats, by points (a stat with no points never counts).
  const topThree = cards.map((values) =>
    values
      .map((v, i) => ({ v, i }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v || a.i - b.i)
      .slice(0, 3)
      .map((x) => x.i)
  );
  const stats: Stat[] = titles.map((title, i) => {
    const col = cards.map((c) => c[i]);
    return {
      title,
      avg: col.reduce((a, b) => a + b, 0) / n,
      min: Math.min(...col),
      max: Math.max(...col),
      top3: topThree.filter((t) => t.includes(i)).length,
    };
  });
  const ranked = [...stats].sort((a, b) => b.avg - a.avg || b.top3 - a.top3);
  const scaleMax = Math.max(10, Math.ceil(Math.max(...stats.map((s) => s.max)) / 10) * 10);

  // The two stats most people put in their top three, and the stat the room differs on most.
  const agreed = [...stats].sort((a, b) => b.top3 - a.top3 || b.avg - a.avg).slice(0, 2).filter((s) => s.top3 > 0);
  const widest = [...stats].sort((a, b) => b.max - b.min - (a.max - a.min))[0];
  const showSplit = widest && widest.max - widest.min >= Math.max(10, config.totalPoints * 0.15);

  return (
    <div className="flex flex-col gap-7">
      <div className="grid items-start gap-8 md:grid-cols-[330px_1fr]">
        <div className="rounded-[22px] bg-[conic-gradient(from_210deg,#ff2252,#ffd2a8,#ff7a9c,#ff2252,#ffd2a8,#ff2252)] p-[2px] shadow-[0_0_34px_rgba(255,34,82,0.28)]">
          <div className="relative overflow-hidden rounded-[20px] bg-[linear-gradient(165deg,#7a0e2c_0%,#4b0820_50%,#2b0412_100%)] px-5 pb-5 pt-4">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_36%,rgba(255,255,255,0.035)_50%,transparent_64%)]" />
            <div className="relative flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-display text-3xl leading-none text-white">{config.cardTitle || "The room"}</span>
                <span className="text-sm text-[#ffd2a8]">{config.cardSubtitle || `${n} ${n === 1 ? "person" : "people"}`}</span>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/25 px-2 py-2">
                <Radar labels={titles} values={stats.map((s) => s.avg)} />
              </div>
              <p className="text-center text-sm font-medium uppercase tracking-[0.14em] text-white">Built for {ranked[0].title}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-base text-white/50">
            <span>Average points across {n} {n === 1 ? "person" : "people"}, biggest first</span>
            <span className="flex items-center gap-5">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-5 rounded-full bg-brand" />
                Average
              </span>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="h-0.5 w-5 bg-white/60" />
                Range people gave
              </span>
            </span>
          </div>
          <ol className="flex flex-col gap-5">
            {ranked.map((s, i) => {
              const hot = i < 2;
              return (
                <li key={s.title} className="grid grid-cols-[28px_1fr_72px] items-center gap-x-4">
                  <span className="text-xl tabular-nums text-white/40">{i + 1}</span>
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className={`truncate text-2xl ${hot ? "font-medium text-white" : "text-white/80"}`}>{s.title}</span>
                      <span className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-0.5 text-base ${s.top3 * 2 >= n ? "border-brand/70 bg-brand/15 text-white" : "border-white/20 text-white/70"}`}>
                        Top 3 for {s.top3} of {n}
                      </span>
                    </div>
                    <div className="relative h-3 rounded-full bg-white/10">
                      <div className={`absolute left-0 top-0 h-3 rounded-full transition-[width] duration-500 ${hot ? "bg-brand" : "bg-[#ff8da6]/80"}`} style={{ width: `${(s.avg / scaleMax) * 100}%` }} />
                      <div className="absolute top-[17px] h-0.5 bg-white/50" style={{ left: `${(s.min / scaleMax) * 100}%`, width: `${((s.max - s.min) / scaleMax) * 100}%` }}>
                        <i className="absolute -top-[3px] left-0 h-2 w-px bg-white/70" />
                        <i className="absolute -top-[3px] right-0 h-2 w-px bg-white/70" />
                      </div>
                    </div>
                  </div>
                  <span className={`text-right text-5xl font-light tabular-nums ${hot ? "text-brand" : "text-white"}`}>{Math.round(s.avg)}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5 text-xl">
        {agreed.length > 0 && (
          <span className="rounded-full border border-brand/70 bg-brand/15 px-5 py-1.5 text-white">
            Most agreed: {agreed.map((s) => s.title).join(" and ")}, top 3 for {agreed.map((s) => s.top3).join(" and ")} of {n}
          </span>
        )}
        {showSplit && (
          <span className="rounded-full border border-brand/70 bg-brand/15 px-5 py-1.5 text-white">
            Biggest split: {widest.title}, {widest.min} to {widest.max}
          </span>
        )}
      </div>
    </div>
  );
}
