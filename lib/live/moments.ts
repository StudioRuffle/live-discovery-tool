// Finds the moments worth talking about in a pre-discovery's answers: where the
// team splits, where ratings or points are far apart, where an image divides
// the room, and where everyone agrees. Pure functions over the raw answers, so
// they can be read and checked without any screen around them.
//
// A moment's `id` is stable (built from the question and item it came from), so
// a facilitator's kept / dropped / reordered list survives new answers arriving.

export type MomentKind = "clash" | "spread" | "reaction" | "voices" | "agreement" | "ranking";

export interface MomentPerson {
  id: string;
  name: string;
  role?: string;
}

export interface Moment {
  id: string;
  kind: MomentKind;
  exerciseId: string;
  title: string; // the question or item being discussed
  subtitle: string; // one plain sentence about the split
  score: number; // 0..1, higher = more worth discussing
  prompt: string; // something for the room to answer
  // Who picked what (clash, agreement, reaction).
  options?: { label: string; people: string[] }[];
  // Every option from one ranking question on a single page: where each person put each one, best average first (ranking).
  ranking?: { places: number; items: { label: string; avg: number; ranks: { person: string; rank: number }[] }[] };
  // Where each person sits on a line (spread).
  scale?: { min: number; max: number; minLabel?: string; maxLabel?: string; points: { person: string; value: number }[] };
  quotes?: { person: string; text: string }[];
  imageUrl?: string;
  // "Why?" notes people left alongside an answer.
  notes?: { person: string; text: string }[];
  // e.g. "Sales and Marketing → sponsors, Events → partners", when roles line up with the sides.
  roleSummary?: string;
}

export interface MomentExercise {
  id: string;
  type: string;
  position: number;
  phase?: string | null;
  config: Record<string, unknown>;
}

export interface MomentResponse {
  attendee_id: string;
  exercise_id: string;
  payload: Record<string, unknown>;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const note = (p: Record<string, unknown>) => str(p.note).trim();
const listNames = (parts: string[]) =>
  parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

// Groups people by the option they picked, keeping any "why" notes.
function group(
  rows: { attendee_id: string; payload: Record<string, unknown> }[],
  pick: (p: Record<string, unknown>) => string | undefined
) {
  const byOption = new Map<string, string[]>();
  const notes: { person: string; text: string }[] = [];
  for (const r of rows) {
    const opt = pick(r.payload);
    if (!opt) continue;
    byOption.set(opt, [...(byOption.get(opt) ?? []), r.attendee_id]);
    const n = note(r.payload);
    if (n) notes.push({ person: r.attendee_id, text: n });
  }
  return { byOption, notes };
}

// How evenly the people are divided: 0 = everyone agrees, towards 1 = an even split.
function divisionScore(counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total < 2) return 0;
  return 1 - Math.max(...counts) / total;
}

function roleSummary(options: { label: string; people: string[] }[], people: MomentPerson[]) {
  const roleOf = (id: string) => people.find((p) => p.id === id)?.role;
  const sets = options
    .map((o) => ({ label: o.label, roles: [...new Set(o.people.map(roleOf).filter((r): r is string => Boolean(r)))] }))
    .filter((s) => s.roles.length > 0);
  if (sets.length < 2) return undefined;
  // Only say it when each side is made of different roles (so roles actually explain the split).
  const seen = new Set<string>();
  for (const s of sets) {
    for (const r of s.roles) {
      if (seen.has(r)) return undefined;
      seen.add(r);
    }
  }
  return sets.map((s) => `${listNames(s.roles)}: ${s.label}`).join(" · ");
}

export function findMoments(args: {
  exercises: MomentExercise[];
  responses: MomentResponse[];
  people: MomentPerson[];
}): Moment[] {
  const { exercises, responses, people } = args;
  const rowsFor = (id: string) => responses.filter((r) => r.exercise_id === id);
  const out: Moment[] = [];

  const clash = (m: {
    id: string;
    exerciseId: string;
    title: string;
    byOption: Map<string, string[]>;
    notes: { person: string; text: string }[];
    labelFor?: (opt: string) => string;
    prompt?: string;
    kind?: MomentKind;
    imageUrl?: string;
  }) => {
    const options = [...m.byOption.entries()]
      .map(([opt, ids]) => ({ label: m.labelFor?.(opt) ?? opt, people: ids }))
      .sort((a, b) => b.people.length - a.people.length);
    const total = options.reduce((n, o) => n + o.people.length, 0);
    if (total < 2) return;
    const score = divisionScore(options.map((o) => o.people.length));
    const rs = roleSummary(options, people);
    if (score === 0) {
      out.push({
        id: `agreement:${m.id}`,
        kind: "agreement",
        exerciseId: m.exerciseId,
        title: m.title,
        subtitle: `Everyone chose "${options[0].label}".`,
        score: 0.2,
        prompt: m.prompt ?? "Is this as settled as it looks? What might we be taking for granted?",
        options,
        notes: m.notes,
        imageUrl: m.imageUrl,
      });
      return;
    }
    const split = options.map((o) => o.people.length).join(" to ");
    out.push({
      id: `clash:${m.id}`,
      kind: m.kind ?? "clash",
      exerciseId: m.exerciseId,
      title: m.title,
      subtitle: `The team split ${split}.`,
      score: 0.5 + score, // clashes outrank everything else
      prompt: m.prompt ?? "What does each side see that the other might be missing?",
      options,
      notes: m.notes,
      roleSummary: rs,
      imageUrl: m.imageUrl,
    });
  };

  const spread = (m: {
    id: string;
    exerciseId: string;
    title: string;
    points: { person: string; value: number }[];
    min: number;
    max: number;
    minLabel?: string;
    maxLabel?: string;
    notes?: { person: string; text: string }[];
    prompt?: string;
  }) => {
    if (m.points.length < 2) return;
    const values = m.points.map((p) => p.value);
    const gap = Math.max(...values) - Math.min(...values);
    const range = m.max - m.min || 1;
    if (gap / range < 0.4) return;
    out.push({
      id: `spread:${m.id}`,
      kind: "spread",
      exerciseId: m.exerciseId,
      title: m.title,
      subtitle: `Answers run from ${Math.min(...values)} to ${Math.max(...values)}.`,
      score: 0.3 + gap / range,
      prompt: m.prompt ?? "What is behind the lowest answer, and what is behind the highest?",
      scale: { min: m.min, max: m.max, minLabel: m.minLabel, maxLabel: m.maxLabel, points: m.points },
      notes: m.notes,
    });
  };

  for (const ex of exercises) {
    const c = ex.config;
    const rows = rowsFor(ex.id);
    if (rows.length < 2) continue;

    if (ex.type === "question") {
      const kind = str(c.kind) || "text";
      const text = str(c.text);
      // The role question is context for the others, not a moment in itself.
      if (/describes your role/i.test(text)) continue;
      if (kind === "choice") {
        const { byOption, notes } = group(rows, (p) => str(p.value) || undefined);
        clash({ id: ex.id, exerciseId: ex.id, title: text, byOption, notes });
      } else if (kind === "scale") {
        const points = rows
          .map((r) => ({ person: r.attendee_id, value: Number(r.payload.value) }))
          .filter((p) => Number.isFinite(p.value));
        const notes = rows
          .filter((r) => note(r.payload))
          .map((r) => ({ person: r.attendee_id, text: note(r.payload) }));
        spread({
          id: ex.id,
          exerciseId: ex.id,
          title: text,
          points,
          min: Number(c.scaleMin ?? 1),
          max: Number(c.scaleMax ?? 5),
          minLabel: str(c.minLabel) || undefined,
          maxLabel: str(c.maxLabel) || undefined,
          notes,
        });
      } else if (kind === "text" || kind === "rivals" || kind === "fill") {
        const quotes = rows
          .map((r) => ({ person: r.attendee_id, text: str(r.payload.text).trim() }))
          .filter((q) => q.text && !/^\(skipped\)$/i.test(q.text) && !/^\(voice note\)$/i.test(q.text));
        if (quotes.length >= 2) {
          out.push({
            id: `voices:${ex.id}`,
            kind: "voices",
            exerciseId: ex.id,
            title: text,
            subtitle: `${quotes.length} people answered.`,
            score: 0.25,
            prompt: "Which of these do you agree with, and which would you push back on?",
            quotes: quotes.slice(0, 8),
          });
        }
      }
    } else if (ex.type === "word_choice" || ex.type === "values_tension") {
      const pairs = (c.pairs as { id: string; left: string; right: string }[] | undefined) ?? [];
      for (const pair of pairs) {
        const { byOption, notes } = group(
          rows.filter((r) => r.payload.pairId === pair.id),
          (p) => str(p.choice) || undefined
        );
        clash({
          id: `${ex.id}:${pair.id}`,
          exerciseId: ex.id,
          title: `${pair.left} or ${pair.right}?`,
          byOption,
          notes,
          labelFor: (o) => (o === "left" ? pair.left : pair.right),
        });
      }
    } else if (ex.type === "sacred_cows") {
      const items = (c.items as { id: string; label: string }[] | undefined) ?? [];
      const verdictLabel: Record<string, string> = { keep: "Keep", flexible: "Flexible", kill: "Kill" };
      for (const item of items) {
        const { byOption, notes } = group(
          rows.filter((r) => r.payload.itemId === item.id),
          (p) => str(p.verdict) || undefined
        );
        clash({
          id: `${ex.id}:${item.id}`,
          exerciseId: ex.id,
          title: `${item.label}: keep, flexible or kill?`,
          byOption,
          notes,
          labelFor: (o) => verdictLabel[o] ?? o,
          prompt: "What is this worth to the people who want it kept, and what does it cost the people who don't?",
        });
      }
    } else if (ex.type === "visual_reaction") {
      const images = (c.images as { id: string; label?: string; url?: string }[] | undefined) ?? [];
      const up = str(c.upLabel) || "Right for us";
      const down = str(c.downLabel) || "Not for us";
      for (const image of images) {
        const { byOption, notes } = group(
          rows.filter((r) => r.payload.imageId === image.id),
          (p) => str(p.reaction) || undefined
        );
        clash({
          id: `${ex.id}:${image.id}`,
          exerciseId: ex.id,
          title: image.label?.trim() || "This image",
          byOption,
          notes,
          labelFor: (o) => (o === "up" ? up : down),
          kind: "reaction",
          imageUrl: image.url,
          prompt: "What is it about this that works for some of you and not others?",
        });
      }
    } else if (ex.type === "point_allocation") {
      const items = (c.items as { id: string; label: string }[] | undefined) ?? [];
      const total = Number(c.totalPoints ?? 100);
      for (const item of items) {
        const points = rows.map((r) => {
          const alloc = (r.payload.allocations as { itemId: string; points: number }[] | undefined) ?? [];
          return { person: r.attendee_id, value: Number(alloc.find((a) => a.itemId === item.id)?.points ?? 0) };
        });
        spread({
          id: `${ex.id}:${item.id}`,
          exerciseId: ex.id,
          title: `${item.label.split(" - ")[0]}: how many of ${total} points?`,
          points,
          min: 0,
          max: total,
          prompt: "Why did some of you spend so much more here than others?",
        });
      }
    } else if (ex.type === "priority_ranking") {
      const items = (c.items as { id: string; label: string }[] | undefined) ?? [];
      for (const item of items) {
        const points = rows
          .map((r) => {
            const order = (r.payload.order as string[] | undefined) ?? [];
            const idx = order.indexOf(item.id);
            return idx === -1 ? null : { person: r.attendee_id, value: idx + 1 };
          })
          .filter((p): p is { person: string; value: number } => p !== null);
        spread({
          id: `${ex.id}:${item.id}`,
          exerciseId: ex.id,
          title: `${item.label.split(" - ")[0]}: where did it rank?`,
          points,
          min: 1,
          max: items.length,
          minLabel: "First",
          maxLabel: "Last",
          prompt: "What made this a first choice for some and a last for others?",
        });
      }
      // The whole question on one page: every option, with everyone's rank for it.
      const ranked = items
        .map((item) => {
          const ranks = rows
            .map((r) => {
              const idx = ((r.payload.order as string[] | undefined) ?? []).indexOf(item.id);
              return idx === -1 ? null : { person: r.attendee_id, rank: idx + 1 };
            })
            .filter((p): p is { person: string; rank: number } => p !== null);
          const avg = ranks.length ? ranks.reduce((n, p) => n + p.rank, 0) / ranks.length : items.length;
          return { label: item.label, avg, ranks };
        })
        .sort((a, b) => a.avg - b.avg);
      if (ranked.length >= 2 && ranked.some((i) => i.ranks.length >= 2)) {
        out.push({
          id: `ranking:${ex.id}`,
          kind: "ranking",
          exerciseId: ex.id,
          title: str(c.text).trim() || "How the room ranked them",
          subtitle: `${rows.length} people ranked ${items.length} options. A first choice scores ${items.length} points, a second ${items.length - 1}, and so on.`,
          score: 0.6,
          prompt: "What made the top choice a first for some and a last for others?",
          ranking: { places: items.length, items: ranked },
        });
      }
    }
  }

  return out.sort((a, b) => b.score - a.score);
}

// Everyone who answered the first "which best describes your role" question, with their role.
export function rolesFrom(exercises: MomentExercise[], responses: MomentResponse[]): Map<string, string> {
  const roleEx = exercises.find(
    (e) => e.type === "question" && /describes your role/i.test(str((e.config as { text?: unknown }).text))
  );
  const roles = new Map<string, string>();
  if (!roleEx) return roles;
  for (const r of responses) {
    if (r.exercise_id !== roleEx.id) continue;
    const v = str(r.payload.value).trim();
    if (v) roles.set(r.attendee_id, v);
  }
  return roles;
}
