// Works out, for each kind of exercise, who answered what and where the room
// splits most. Pure functions over the raw answers, so they can be read and
// checked without any screen around them.

import type { PeopleRow, Person } from "./people";

export interface Split {
  title: string; // what to talk about
  detail: string; // who is furthest apart, in a sentence
  ids: string[]; // the people at the two ends
}

const nameOf = (people: Person[], id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
const join = (people: Person[], ids: string[]) => ids.map((i) => nameOf(people, i)).join(" and ");

// --- two sides: pairs, up/down reactions, keep / flexible / kill -----------

export interface SideItem {
  id: string;
  label: string;
}

// Groups people by the option they picked for each item.
export function sidesByItem(
  items: SideItem[],
  rows: PeopleRow[],
  itemKey: (p: Record<string, unknown>) => string | undefined,
  optionOf: (p: Record<string, unknown>) => string | undefined,
  options: string[]
) {
  return items.map((item) => {
    const byOption: Record<string, string[]> = Object.fromEntries(options.map((o) => [o, []]));
    const notes: Record<string, string> = {};
    for (const r of rows) {
      if (itemKey(r.payload) !== item.id) continue;
      const opt = optionOf(r.payload);
      if (opt && byOption[opt]) byOption[opt].push(r.attendeeId);
      const note = String((r.payload as { note?: unknown }).note ?? "").trim();
      if (note) notes[r.attendeeId] = note;
    }
    return { item, byOption, notes };
  });
}

// The item where the room is most evenly divided (two-sided options).
export function biggestSideSplit(
  grouped: ReturnType<typeof sidesByItem>,
  options: string[],
  labels: Record<string, string>,
  people: Person[],
  labelsFor?: (itemId: string) => Record<string, string>
): Split | null {
  let best: { score: number; entry: (typeof grouped)[number] } | null = null;
  for (const entry of grouped) {
    const counts = options.map((o) => entry.byOption[o].length);
    const total = counts.reduce((a, b) => a + b, 0);
    if (total < 2) continue;
    const score = 1 - Math.max(...counts) / total; // 0 = everyone agrees
    if (!best || score > best.score) best = { score, entry };
  }
  if (!best) return null;
  if (best.score === 0) return { title: "Everyone agrees on every one of these", detail: "Everyone gave the same answers.", ids: [] };
  const sides = options.filter((o) => best!.entry.byOption[o].length > 0);
  const ids = sides.flatMap((o) => best!.entry.byOption[o].slice(0, 1));
  const l = labelsFor?.(best.entry.item.id) ?? labels;
  const parts = sides.map((o) => `${join(people, best!.entry.byOption[o])} → ${l[o] ?? o}`);
  return { title: `Biggest difference: ${best.entry.item.label}`, detail: parts.join(" · "), ids };
}

// --- ranking ---------------------------------------------------------------

export function rankingGrid(items: SideItem[], rows: PeopleRow[]) {
  const ranks = new Map<string, Map<string, number>>(); // item -> person -> rank (1 = first)
  for (const r of rows) {
    const order = (r.payload as { order?: unknown }).order;
    if (!Array.isArray(order)) continue;
    order.forEach((id, i) => {
      const m = ranks.get(String(id)) ?? new Map<string, number>();
      m.set(r.attendeeId, i + 1);
      ranks.set(String(id), m);
    });
  }
  const lines = items.map((item) => {
    const m = ranks.get(item.id) ?? new Map<string, number>();
    const values = [...m.values()];
    const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : Infinity;
    return { item, ranks: m, mean, spread: values.length ? Math.max(...values) - Math.min(...values) : 0 };
  });
  return lines.sort((a, b) => a.mean - b.mean);
}

export function biggestRankingSplit(grid: ReturnType<typeof rankingGrid>, people: Person[]): Split | null {
  const best = [...grid].sort((a, b) => b.spread - a.spread)[0];
  if (!best || best.ranks.size < 2) return null;
  if (best.spread < 2) return { title: "The room is close on the order", detail: "Nobody is more than one place apart on any item.", ids: [] };
  const entries = [...best.ranks.entries()];
  const high = entries.reduce((a, b) => (b[1] < a[1] ? b : a));
  const low = entries.reduce((a, b) => (b[1] > a[1] ? b : a));
  return {
    title: `Biggest difference: ${best.item.label}`,
    detail: `${nameOf(people, high[0])} put it #${high[1]}, ${nameOf(people, low[0])} put it #${low[1]}`,
    ids: [high[0], low[0]],
  };
}

// --- points ----------------------------------------------------------------

export function pointsGrid(items: SideItem[], rows: PeopleRow[]) {
  const points = new Map<string, Map<string, number>>(); // item -> person -> points
  for (const r of rows) {
    const list = (r.payload as { allocations?: { itemId?: string; points?: number }[] }).allocations;
    if (!Array.isArray(list)) continue;
    for (const a of list) {
      if (!a.itemId) continue;
      const m = points.get(a.itemId) ?? new Map<string, number>();
      m.set(r.attendeeId, Number(a.points) || 0);
      points.set(a.itemId, m);
    }
  }
  const people = new Set(rows.map((r) => r.attendeeId));
  const lines = items.map((item) => {
    const m = points.get(item.id) ?? new Map<string, number>();
    for (const id of people) if (!m.has(id)) m.set(id, 0);
    const values = [...m.values()];
    const total = values.reduce((a, b) => a + b, 0);
    return { item, points: m, total, spread: values.length ? Math.max(...values) - Math.min(...values) : 0 };
  });
  return lines.sort((a, b) => b.total - a.total);
}

export function biggestPointsSplit(grid: ReturnType<typeof pointsGrid>, people: Person[]): Split | null {
  const best = [...grid].sort((a, b) => b.spread - a.spread)[0];
  if (!best || best.points.size < 2 || best.spread < 15) return best && best.points.size >= 2 ? { title: "Points are spread alike", detail: "No one is far from anyone else on any item.", ids: [] } : null;
  const entries = [...best.points.entries()];
  const high = entries.reduce((a, b) => (b[1] > a[1] ? b : a));
  const low = entries.reduce((a, b) => (b[1] < a[1] ? b : a));
  return {
    title: `Biggest difference: ${best.item.label}`,
    detail: `${nameOf(people, high[0])} gave it ${high[1]}, ${nameOf(people, low[0])} gave it ${low[1]}`,
    ids: [high[0], low[0]],
  };
}

// --- perceptual map --------------------------------------------------------

export interface MapDot {
  personId: string;
  x: number;
  y: number;
}

export function mapDots(competitors: { id: string; name: string }[], rows: PeopleRow[]) {
  return competitors.map((c) => {
    const dots: MapDot[] = [];
    for (const r of rows) {
      const list = (r.payload as { placements?: { competitorId?: string; x?: number; y?: number }[] }).placements;
      const p = Array.isArray(list) ? list.find((x) => x.competitorId === c.id) : undefined;
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) dots.push({ personId: r.attendeeId, x: Number(p.x), y: Number(p.y) });
    }
    let spread = 0;
    let pair: [string, string] | null = null;
    for (let i = 0; i < dots.length; i++)
      for (let j = i + 1; j < dots.length; j++) {
        const d = Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y);
        if (d > spread) {
          spread = d;
          pair = [dots[i].personId, dots[j].personId];
        }
      }
    return { competitor: c, dots, spread, pair };
  });
}

export function biggestMapSplit(grid: ReturnType<typeof mapDots>, people: Person[]): Split | null {
  const best = [...grid].sort((a, b) => b.spread - a.spread)[0];
  if (!best || !best.pair) return null;
  if (best.spread < 0.25) return { title: "The room sees the map the same way", detail: "Every dot sits close to everyone else's.", ids: [] };
  return { title: `Biggest difference: ${best.competitor.name}`, detail: `${join(people, best.pair)} place it furthest apart`, ids: best.pair };
}

// --- scale question (one number each) --------------------------------------

export function biggestScaleSplit(rows: PeopleRow[], people: Person[]): Split | null {
  const vals = rows
    .map((r) => ({ id: r.attendeeId, v: Number((r.payload as { value?: unknown }).value) }))
    .filter((x) => Number.isFinite(x.v));
  if (vals.length < 2) return null;
  const hi = vals.reduce((a, b) => (b.v > a.v ? b : a));
  const lo = vals.reduce((a, b) => (b.v < a.v ? b : a));
  if (hi.v - lo.v < 2) return { title: "The room is about as confident as each other", detail: `Answers sit between ${lo.v} and ${hi.v}.`, ids: [] };
  return { title: "Biggest gap between two answers", detail: `${nameOf(people, hi.id)} said ${hi.v}, ${nameOf(people, lo.id)} said ${lo.v}`, ids: [hi.id, lo.id] };
}
