"use client";

import { useState } from "react";
import type { Moment, MomentPerson } from "@/lib/live/moments";
import { splitLabel } from "@/components/discovery/option-label";
import { SplitSides } from "./split-sides";
import { CommentsToggle } from "./comments-toggle";

const KIND_LABEL: Record<Moment["kind"], string> = {
  clash: "Clash",
  spread: "Spread",
  reaction: "Reaction",
  voices: "In their words",
  agreement: "Agreement",
  ranking: "Ranking",
};

// One opening moment, as it appears on the room screen. Anonymous to start with:
// only counts and positions show, and names are one switch away.
export function MomentSlide({
  moment,
  people,
  index,
  total,
  recap = false,
}: {
  moment: Moment;
  people: MomentPerson[];
  index: number;
  total: number;
  recap?: boolean;
}) {
  const [names, setNames] = useState(false);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
  const maxCount = Math.max(1, ...(moment.options ?? []).map((o) => o.people.length));
  const totalPeople = (moment.options ?? []).reduce((n, o) => n + o.people.length, 0);

  // A moment built on an image (a reaction) gets the whole screen: the picture big on the left, the split and
  // the "why" notes beside it. Any other moment keeps the narrower single column.
  const withImage = Boolean(moment.imageUrl);
  const wide = withImage;

  return (
    <div data-wide={wide ? "" : undefined} className="flex flex-col gap-6 pb-3">
      <div className="flex flex-col gap-3">
        <p className="text-base font-semibold uppercase tracking-[0.16em] text-brand">
          {recap ? "Recap" : "Moment"} {index} of {total} · {KIND_LABEL[moment.kind]}
        </p>
        <h3 className="headline text-balance text-5xl leading-[1.1]">{moment.title}</h3>
        <p className="text-2xl text-white/60">{moment.subtitle}</p>
      </div>

      <div className={withImage ? "grid items-start gap-10 lg:grid-cols-[1.7fr_1fr]" : "contents"}>
      {moment.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded reaction image, not a static asset
        <img src={moment.imageUrl} alt="" className="max-h-[42rem] w-auto max-w-full justify-self-start rounded-2xl border border-white/15 object-contain" />
      )}
      <div className={withImage ? "flex flex-col gap-8" : "contents"}>

      {moment.options && moment.options.length <= 4 && (
        <SplitSides
          total={totalPeople}
          sides={moment.options.map((o) => ({
            key: o.label,
            label: o.label,
            count: o.people.length,
            comments: (moment.notes ?? [])
              .map((n, i) => ({ n, i }))
              .filter(({ n }) => o.people.includes(n.person))
              .map(({ n, i }) => ({ id: `${n.person}-${i}`, text: n.text, author: names ? nameOf(n.person) : undefined })),
            chips: names ? (
              <p className="flex flex-wrap gap-2 pt-1">
                {o.people.map((id) => (
                  <span key={id} className="glass-still rounded-xl px-3 py-1 text-lg text-white/85">
                    {nameOf(id)}
                  </span>
                ))}
              </p>
            ) : undefined,
          }))}
        />
      )}

      {moment.options && moment.options.length > 4 && (
        <ul className="flex flex-col gap-5">
          {moment.options.map((o, i) => {
            const { title, detail } = splitLabel(o.label);
            return (
              <li key={o.label} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-6">
                  <span className="min-w-0 text-2xl leading-snug">
                    {title}
                    {detail && <span className="block text-lg text-white/55">{detail}</span>}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-3xl font-light tabular-nums text-white">
                    {o.people.length}
                    {totalPeople > 0 && <span className="ml-2 text-lg text-white/40">of {totalPeople}</span>}
                  </span>
                </div>
                <div className="h-3 rounded-full bg-white/12">
                  <div
                    className={`h-3 rounded-full transition-[width] duration-500 ${i === 0 ? "bg-brand" : "bg-white/55"}`}
                    style={{ width: `${(o.people.length / maxCount) * 100}%` }}
                  />
                </div>
                {names && <p className="text-lg text-white/75">{o.people.map(nameOf).join(", ")}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {moment.ranking && <RankingBars ranking={moment.ranking} names={names} nameOf={nameOf} />}

      {moment.scale && <ScaleStacks scale={moment.scale} names={names} nameOf={nameOf} />}

      {moment.quotes && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {moment.quotes.map((q, i) => (
            <li key={`${q.person}-${i}`} className="rounded-2xl glass-still px-6 py-5 text-2xl leading-snug">
              &ldquo;{q.text}&rdquo;
              {names && <span className="mt-2 block text-lg text-white/55">{nameOf(q.person)}</span>}
            </li>
          ))}
        </ul>
      )}

      {moment.notes && moment.notes.length > 0 && !(moment.options && moment.options.length > 0) && (
        <CommentsToggle
          comments={moment.notes.map((n, i) => ({ id: `${n.person}-${i}`, text: n.text, author: names ? nameOf(n.person) : undefined }))}
        />
      )}

      {names && moment.roleSummary && <p className="text-lg text-white/60">{moment.roleSummary}</p>}
      </div>
      </div>

      <div className="flex justify-end border-t border-white/10 pt-5">
        <button
          type="button"
          onClick={() => setNames((v) => !v)}
          aria-pressed={names}
          className={`shrink-0 rounded-xl px-4 py-2 text-base font-medium ${names ? "glass-btn" : "glass text-white/80"}`}
        >
          {names ? "Names on" : "Show names"}
        </button>
      </div>
    </div>
  );
}

// Each answer is a dot, stacked on its number so overlaps read as a pile, not one dot.
function ScaleStacks({
  scale,
  names,
  nameOf,
}: {
  scale: NonNullable<Moment["scale"]>;
  names: boolean;
  nameOf: (id: string) => string;
}) {
  // Short scales get a column per number; wide ones (like 0 to 100 points) are
  // grouped into ten columns so the numbers don't run off the screen.
  const range = scale.max - scale.min;
  const wide = range > 10;
  const columns = wide ? 10 : range + 1;
  const bucketOf = (v: number) => (wide ? Math.min(columns - 1, Math.floor(((v - scale.min) / (range + 1)) * columns)) : v - scale.min);
  const cols = Array.from({ length: columns }, (_, i) => scale.points.filter((p) => bucketOf(p.value) === i));
  const labelFor = (i: number) => (wide ? "" : String(scale.min + i));
  const tallest = Math.max(1, ...cols.map((c) => c.length));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-2" style={{ minHeight: tallest * 28 + 8 }}>
        {cols.map((col, i) => (
          <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1.5">
            {col.map((p, i) => (
              <span key={`${p.person}-${i}`} className="flex flex-col items-center">
                <span className="block h-5 w-5 rounded-full border-2 border-brand bg-white" />
                {names && <span className="mt-0.5 whitespace-nowrap text-sm text-white/80">{nameOf(p.person)}</span>}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="flex justify-between gap-2 border-t border-white/20 pt-2 text-lg tabular-nums text-white/55">
        {cols.map((_, i) => (
          <span key={i} className="flex-1 text-center">
            {labelFor(i)}
          </span>
        ))}
      </div>
      <div className="flex justify-between text-lg text-white/55">
        <span>{scale.minLabel ?? scale.min}</span>
        <span>{scale.maxLabel ?? scale.max}</span>
      </div>
    </div>
  );
}

// Every option from one ranking question, best first, as a bar and one number: a first choice scores
// the most points and a last choice the fewest, summed across the room. Names show who put it first.
function RankingBars({
  ranking,
  names,
  nameOf,
}: {
  ranking: NonNullable<Moment["ranking"]>;
  names: boolean;
  nameOf: (id: string) => string;
}) {
  const scored = ranking.items
    .map((item) => ({ ...item, points: item.ranks.reduce((n, r) => n + (ranking.places + 1 - r.rank), 0) }))
    .sort((a, b) => b.points - a.points);
  const top = Math.max(1, ...scored.map((s) => s.points));
  return (
    <ul className="flex flex-col gap-6">
      {scored.map((item, i) => {
        const { title, detail } = splitLabel(item.label);
        const first = item.ranks.filter((r) => r.rank === 1);
        return (
          <li key={item.label} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-6">
              <span className="min-w-0 text-2xl leading-snug">
                {title}
                {detail && <span className="block text-lg text-white/55">{detail}</span>}
              </span>
              <span className="shrink-0 whitespace-nowrap text-3xl font-light tabular-nums text-white">
                {item.points}
                <span className="ml-2 text-lg text-white/40">points</span>
              </span>
            </div>
            <div className="h-3 rounded-full bg-white/12">
              <div
                className={`h-3 rounded-full transition-[width] duration-500 ${i === 0 ? "bg-brand" : "bg-white/55"}`}
                style={{ width: `${(item.points / top) * 100}%` }}
              />
            </div>
            {names && first.length > 0 && <p className="text-lg text-white/75">First choice for {first.map((r) => nameOf(r.person)).join(", ")}</p>}
          </li>
        );
      })}
    </ul>
  );
}
