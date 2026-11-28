"use client";

import { Radar } from "@/components/discovery/scorecard-card";
import { splitLabel } from "@/components/discovery/option-label";
import type { PeopleRow, Person } from "@/lib/live/people";
import type { PointAllocationConfig } from "@/lib/types";

// The room screen for a scorecard: everyone's card appears, grouped by what they put the
// most points on, so you can see the camps at a glance.

interface Card {
  person: Person;
  values: number[];
  top: number;
}

function Avatar({ person, size }: { person: Person; size: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full font-bold text-black" style={{ background: person.color, width: size, height: size, fontSize: size * 0.4 }}>
      {person.initial}
    </span>
  );
}

function MiniCard({ card, config, names, delay }: { card: Card; config: PointAllocationConfig; names: boolean; delay: number }) {
  const titles = config.items.map((i) => splitLabel(i.label).title);
  // Every stat on the card, biggest first, so the main things read from the top.
  const rows = titles.map((title, i) => ({ title, value: card.values[i] })).sort((a, b) => b.value - a.value);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <li className="reveal-pop w-full rounded-[18px] bg-[conic-gradient(from_210deg,#ff2252,#ffd2a8,#ff7a9c,#ff2252,#ffd2a8,#ff2252)] p-[2px] shadow-[0_0_28px_rgba(255,34,82,0.25)]" style={{ animationDelay: `${delay}ms` }}>
      <div className="relative overflow-hidden rounded-[16px] bg-[linear-gradient(165deg,#7a0e2c_0%,#4b0820_50%,#2b0412_100%)] px-3 pb-3 pt-2.5">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_36%,rgba(255,255,255,0.035)_50%,transparent_64%)]" />
        <div className="relative flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <Avatar person={card.person} size={22} />
            <span className="min-w-0 truncate text-sm font-medium text-white">{names ? card.person.name : (config.cardTitle || "Card")}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-[104px] shrink-0 rounded-xl border border-white/10 bg-black/25 px-1 py-1.5">
              <Radar labels={titles} values={card.values} compact />
            </div>
            <ul className="flex min-w-0 flex-1 flex-col gap-[2px]">
              {rows.map((r, i) => (
                <li
                  key={r.title}
                  className="flex items-center justify-between gap-2 rounded-[4px] px-1.5 py-[2px] text-[12px] leading-[14px]"
                  style={{ background: `linear-gradient(to right, rgba(255,34,82,${i === 0 && r.value > 0 ? 0.55 : 0.32}) ${(r.value / max) * 100}%, rgba(255,255,255,0.07) ${(r.value / max) * 100}%)` }}
                >
                  <span className={`truncate ${r.value > 0 ? "text-white" : "text-white/35"}`}>{r.title}</span>
                  <span className={`shrink-0 font-semibold tabular-nums ${r.value > 0 ? "text-white" : "text-white/35"}`}>{r.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </li>
  );
}

export function ScorecardGroups({ config, people, rows, names }: { config: PointAllocationConfig; people: Person[]; rows: PeopleRow[]; names: boolean }) {
  const cards: Card[] = [];
  for (const row of rows) {
    const person = people.find((p) => p.id === row.attendeeId);
    const list = (row.payload as { allocations?: { itemId?: string; points?: number }[] }).allocations;
    if (!person || !Array.isArray(list)) continue;
    const values = config.items.map((item) => Number(list.find((a) => a.itemId === item.id)?.points) || 0);
    const top = values.indexOf(Math.max(...values));
    cards.push({ person, values, top });
  }
  if (cards.length === 0) return <p className="text-center text-2xl text-white/40">No cards yet.</p>;

  const groups = config.items
    .map((item, index) => ({ item, index, cards: cards.filter((c) => c.top === index) }))
    .filter((g) => g.cards.length > 0)
    .sort((a, b) => b.cards.length - a.cards.length || a.index - b.index);

  let n = 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="[column-gap:1rem] [column-width:320px]">
        {groups.map((g) => (
          <section key={g.item.id} className="mb-4 flex break-inside-avoid flex-col items-center gap-3 rounded-3xl border border-white/10 bg-black/20 px-4 pb-4 pt-5">
            <header className="flex flex-col items-center gap-1 text-center">
              <p className="text-5xl font-light leading-none tabular-nums text-brand">{g.cards.length}</p>
              <h3 className="text-balance font-display text-2xl leading-tight text-white">{splitLabel(g.item.label).title}</h3>
            </header>
            <ul className="flex w-full flex-col gap-3">
              {g.cards.map((card) => (
                <MiniCard key={card.person.id} card={card} config={config} names={names} delay={n++ * 110} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
