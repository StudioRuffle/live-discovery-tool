import type { SupabaseClient } from "@supabase/supabase-js";
import { parseIntroText } from "../intro-text";
import type { Delivery, ExerciseType, PhaseId, QuestionItemConfig } from "../types";

// Turns the answers in one or more sessions into plain, countable evidence.
// All counting, ranking and splitting happens HERE, in code - the model that
// later writes the strategy is only ever handed these results and the exact
// quotes, so it can't miscount or reword what someone said.
//
// Deliberately free of any framework import (type-only imports from ../types)
// so it can also be exercised from a plain script.

export type SourceTag = "From Pre-Discovery Session" | "From Live Session";

export interface EvidenceQuote {
  id: string; // stable, so a later step can cite a quote by id and have the code paste the verbatim text
  text: string; // exactly what the person wrote
  context?: string; // what they were answering, e.g. the option picked; shown to the writer, never part of the quote
  role?: string;
  source: SourceTag;
  imageUrl?: string; // the image the person attached to this answer, if any
}

// An image a respondent saw or uploaded. Its description is written later by
// the image reader and stored in Evidence.imageNotes, keyed by url.
export interface EvidenceImage {
  url: string;
  label: string;
}

export interface EvidenceItem {
  exerciseId: string;
  sessionId: string;
  sessionName: string;
  discoveryId: string;
  discoveryName: string;
  delivery: Delivery;
  source: SourceTag;
  phase: PhaseId | null;
  type: ExerciseType;
  position: number;
  prompt: string;
  respondents: number;
  lines: string[]; // deterministic results, one fact per line
  quotes: EvidenceQuote[];
  flags: string[]; // things worth knowing: a split room, skipped answers, voice notes not read
  images?: EvidenceImage[];
}

export interface EvidenceSource {
  sessionId: string;
  sessionName: string;
  discoveries: { id: string; name: string; delivery: Delivery; exerciseCount: number; respondents: number }[];
}

export interface Evidence {
  sources: EvidenceSource[];
  items: EvidenceItem[];
  // What each image looks like, written by the image reader. Filled in after
  // the draft is created, so a draft made before this existed has none.
  imageNotes?: Record<string, string>;
  // Answers to "to confirm" items brought over from an earlier draft. They are
  // fed to the writer like any answer given in this draft.
  // Set when the draft has been finalised (read-only until reopened).
  // "decisions" for drafts written as the fourteen-decision strategy; absent for the older seventeen-section drafts.
  format?: "decisions";
  // How the client page looks for a decisions draft: "brandless" is the plain black-and-white page, "branded" is the Studio Ruffle red look. Absent means brandless.
  look?: "branded" | "brandless";
  finalisedAt?: string;
  // Unguessable token in the public link for the finalised strategy (/s/<token>). Removed to switch the link off.
  shareToken?: string;
  carriedAnswers?: { sectionId: string; question: string; answer: string }[];
}

// Only images held in this project's own public storage are ever fetched. An
// attendee's answer is client-supplied, so any other address is ignored.
export function isOwnStorageUrl(url: unknown): url is string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return typeof url === "string" && Boolean(base) && url.startsWith(`${base}/storage/v1/object/public/`);
}

export const IMAGE_UNREADABLE = "__unreadable__";

// Images from answered exercises that haven't been described yet.
export function undescribedImages(evidence: Evidence): EvidenceImage[] {
  const seen = new Set<string>();
  const out: EvidenceImage[] = [];
  for (const item of evidence.items) {
    if (item.respondents === 0) continue;
    for (const img of item.images ?? []) {
      if (seen.has(img.url) || evidence.imageNotes?.[img.url]) continue;
      seen.add(img.url);
      out.push(img);
    }
  }
  return out;
}

interface ExerciseRow {
  id: string;
  session_id: string;
  discovery_id: string | null;
  type: ExerciseType;
  position: number;
  phase: PhaseId | null;
  intro_text: string | null;
  config: Record<string, unknown>;
}

interface ResponseRow {
  exercise_id: string;
  attendee_id: string;
  payload: Record<string, unknown>;
}

const PAGE = 1000;
// A split is only worth flagging with enough people, and when the minority
// side holds a real share of the room.
const SPLIT_MIN_RESPONDENTS = 4;
const SPLIT_MINORITY_SHARE = 0.35;

const PLACEHOLDER = /^\((skipped|voice note)\)$/i;

async function fetchAll<T>(
  run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await run(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function assembleEvidence(supabase: SupabaseClient, sessionIds: string[]): Promise<Evidence> {
  if (sessionIds.length === 0) return { sources: [], items: [] };

  const [{ data: sessions, error: sErr }, { data: discoveries, error: dErr }] = await Promise.all([
    supabase.from("sessions").select("id, name").in("id", sessionIds),
    supabase.from("discoveries").select("id, session_id, name, delivery, position").in("session_id", sessionIds),
  ]);
  if (sErr) throw new Error(sErr.message);
  if (dErr) throw new Error(dErr.message);

  const exercises = await fetchAll<ExerciseRow>((from, to) =>
    supabase
      .from("exercises")
      .select("id, session_id, discovery_id, type, position, phase, intro_text, config")
      .in("session_id", sessionIds)
      .order("position")
      .range(from, to)
  );
  const exerciseIds = exercises.map((e) => e.id);
  const responses = exerciseIds.length
    ? await fetchAll<ResponseRow>((from, to) =>
        supabase
          .from("responses")
          .select("exercise_id, attendee_id, payload")
          .in("exercise_id", exerciseIds)
          .range(from, to)
      )
    : [];

  const byExercise = new Map<string, ResponseRow[]>();
  for (const r of responses) {
    const list = byExercise.get(r.exercise_id) ?? [];
    list.push(r);
    byExercise.set(r.exercise_id, list);
  }

  const sessionName = new Map((sessions ?? []).map((s) => [s.id as string, s.name as string]));
  const discoveryById = new Map((discoveries ?? []).map((d) => [d.id as string, d]));

  // Each discovery has one "which best describes your role?" question at
  // most; its answers let results be read by role (sales vs marketing...).
  const roleByDiscovery = new Map<string, Map<string, string>>();
  for (const ex of exercises) {
    if (ex.type !== "question" || !ex.discovery_id) continue;
    const cfg = ex.config as unknown as QuestionItemConfig;
    if (cfg.kind !== "choice" || !/\brole\b/i.test(cfg.text ?? "")) continue;
    const roles = new Map<string, string>();
    for (const r of byExercise.get(ex.id) ?? []) {
      const text = String((r.payload as { text?: unknown }).text ?? "").trim();
      if (text) roles.set(r.attendee_id, text);
    }
    roleByDiscovery.set(ex.discovery_id, roles);
  }

  const items: EvidenceItem[] = [];
  for (const ex of exercises) {
    const discovery = ex.discovery_id ? discoveryById.get(ex.discovery_id) : undefined;
    if (!discovery) continue; // legacy rows with no discovery can't be placed
    // "Predict the room" is a warm-up game about the other exercises, not evidence.
    if (ex.type === "question" && (ex.config as unknown as QuestionItemConfig).kind === "predict") continue;
    // A hold screen is just a pause in the run of the workshop, not something anyone answered.
    if (ex.type === "question" && (ex.config as unknown as QuestionItemConfig).kind === "hold") continue;
    const delivery = discovery.delivery as Delivery;
    const source: SourceTag = delivery === "live" ? "From Live Session" : "From Pre-Discovery Session";
    const rows = byExercise.get(ex.id) ?? [];
    const ctx: Ctx = {
      ex,
      rows,
      source,
      roles: roleByDiscovery.get(discovery.id as string) ?? new Map(),
    };
    const built = summarise(ctx);
    items.push({
      exerciseId: ex.id,
      sessionId: ex.session_id,
      sessionName: sessionName.get(ex.session_id) ?? "",
      discoveryId: discovery.id as string,
      discoveryName: discovery.name as string,
      delivery,
      source,
      phase: ex.phase,
      type: ex.type,
      position: ex.position,
      prompt: promptFor(ex),
      respondents: new Set(rows.map((r) => r.attendee_id)).size,
      lines: built.lines,
      quotes: built.quotes,
      flags: built.flags,
      ...(built.images.length ? { images: built.images } : {}),
    });
  }

  const sources: EvidenceSource[] = sessionIds
    .filter((id) => sessionName.has(id))
    .map((id) => ({
      sessionId: id,
      sessionName: sessionName.get(id) ?? "",
      discoveries: (discoveries ?? [])
        .filter((d) => d.session_id === id)
        .sort((a, b) => (a.position as number) - (b.position as number))
        .map((d) => {
          const own = items.filter((i) => i.discoveryId === d.id);
          const attendees = new Set<string>();
          for (const i of own) for (const r of byExercise.get(i.exerciseId) ?? []) attendees.add(r.attendee_id);
          return {
            id: d.id as string,
            name: d.name as string,
            delivery: d.delivery as Delivery,
            exerciseCount: own.length,
            respondents: attendees.size,
          };
        }),
    }));

  return { sources, items };
}

// --- per-exercise summaries ---------------------------------------------

interface Ctx {
  ex: ExerciseRow;
  rows: ResponseRow[];
  source: SourceTag;
  roles: Map<string, string>;
}

interface Built {
  lines: string[];
  quotes: EvidenceQuote[];
  flags: string[];
  images: EvidenceImage[];
}

function promptFor(ex: ExerciseRow): string {
  if (ex.type === "question") return String((ex.config as unknown as QuestionItemConfig).text ?? "");
  const intro = parseIntroText(ex.intro_text);
  return intro.title || intro.body || ex.type.replace(/_/g, " ");
}

function summarise(ctx: Ctx): Built {
  const out: Built = { lines: [], quotes: [], flags: [], images: [] };
  if (ctx.rows.length === 0) {
    out.flags.push("No answers yet");
    return out;
  }
  switch (ctx.ex.type) {
    case "question":
      question(ctx, out);
      break;
    case "values_tension":
    case "word_choice":
      pairs(ctx, out);
      break;
    case "point_allocation":
      pointAllocation(ctx, out);
      break;
    case "priority_ranking":
      priorityRanking(ctx, out);
      break;
    case "perceptual_map":
      perceptualMap(ctx, out);
      break;
    case "visual_reaction":
      reactions(ctx, out, "imageId", "images");
      break;
    case "journey_stage_reaction":
      reactions(ctx, out, "itemId", "stages");
      break;
    case "sacred_cows":
      sacredCows(ctx, out);
      break;
    case "colour_reaction":
      colours(ctx, out);
      break;
    case "moodboard_sort":
    case "dos_and_donts":
      gallerySort(ctx, out);
      break;
    case "word_to_image_bridge":
    case "typography_pairing":
      galleryChoice(ctx, out);
      break;
    case "attendee_references":
      references(ctx, out);
      break;
    case "competitive_rating_matrix":
      ratingMatrix(ctx, out);
      break;
    case "keep_cut":
      keepCut(ctx, out);
      break;
    default:
      out.flags.push(`Results for "${ctx.ex.type}" are not summarised yet`);
  }
  return out;
}

function labelMap(list: unknown, labelKey = "label"): Map<string, string> {
  const map = new Map<string, string>();
  if (Array.isArray(list)) {
    for (const item of list as Record<string, unknown>[]) {
      if (item && typeof item.id === "string") {
        map.set(item.id, String(item[labelKey] ?? item.name ?? item.id));
      }
    }
  }
  return map;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function pct(n: number, total: number): string {
  return total ? `${Math.round((n / total) * 100)}%` : "0%";
}

function addQuote(ctx: Ctx, out: Built, idSuffix: string, attendeeId: string, text: string, prefix = "") {
  const clean = text.trim();
  if (!clean || PLACEHOLDER.test(clean)) return;
  out.quotes.push({
    id: `${ctx.ex.id}:${attendeeId}${idSuffix ? `:${idSuffix}` : ""}`,
    text: clean,
    context: prefix ? prefix.replace(/^\(|\)$/g, "").replace(/:$/, "") : undefined,
    role: ctx.roles.get(attendeeId),
    source: ctx.source,
  });
}

function addConfigImages(out: Built, images: { url?: string; label?: string; mediaType?: string }[] | undefined, fallback: string) {
  (images ?? []).forEach((img, i) => {
    if (img.mediaType === "video" || !isOwnStorageUrl(img.url) || out.images.some((x) => x.url === img.url)) return;
    out.images.push({ url: img.url, label: img.label?.trim() || `${fallback} ${i + 1}` });
  });
}

function isSplit(a: number, b: number): boolean {
  const total = a + b;
  return total >= SPLIT_MIN_RESPONDENTS && Math.min(a, b) / total >= SPLIT_MINORITY_SHARE;
}

// Write & Vote: every idea the room wrote, ranked by votes. The top ideas are
// kept as quotes so the strategy can use the room's own language.
function wall(ctx: Ctx, out: Built) {
  const ideas: { key: string; author: string; text: string }[] = [];
  const votes = new Map<string, number>();
  // A poster vote runs on a fixed set of lines picked earlier, so those are the "ideas".
  for (const l of (ctx.ex.config as unknown as QuestionItemConfig).pool ?? []) ideas.push({ key: `pool:${l.id}`, author: "pool", text: l.text.trim() });
  for (const r of ctx.rows) {
    const p = r.payload as { kind?: string; itemId?: string; text?: string; ideaKey?: string; rank?: number };
    const votesEach = (ctx.ex.config as unknown as QuestionItemConfig).votesEach ?? 3;
    if (p.kind === "idea" && p.itemId && p.text) ideas.push({ key: `${r.attendee_id}:${p.itemId}`, author: r.attendee_id, text: p.text.trim() });
    else if (p.kind === "vote" && p.ideaKey) votes.set(p.ideaKey, (votes.get(p.ideaKey) ?? 0) + (typeof p.rank === "number" ? Math.max(1, votesEach - p.rank + 1) : 1));
  }
  if (ideas.length === 0) {
    out.flags.push("No ideas were written");
    return;
  }
  const ranked = [...ideas].sort((a, b) => (votes.get(b.key) ?? 0) - (votes.get(a.key) ?? 0));
  for (const idea of ranked) out.lines.push(`"${idea.text}": ${plural(votes.get(idea.key) ?? 0, "vote")}`);
  ranked.slice(0, 3).forEach((idea, n) => addQuote(ctx, out, `wall-${n}`, idea.author, idea.text, `(${plural(votes.get(idea.key) ?? 0, "vote")})`));
  if ([...votes.values()].reduce((a, b) => a + b, 0) === 0) out.flags.push("Ideas were written but nobody has voted yet");
}

function question(ctx: Ctx, out: Built) {
  const cfg = ctx.ex.config as unknown as QuestionItemConfig;
  const kind = cfg.kind ?? "text";
  let skipped = 0;
  let voice = 0;

  if (kind === "wall") {
    wall(ctx, out);
    return;
  }

  if (kind === "personality") {
    // The room checked a personality profile built from the pre-discovery: how many did, and which traits they added.
    const given = ctx.rows.map((r) => r.payload as { added?: string; same?: boolean });
    out.lines.push(`${plural(given.length, "person", "people")} checked the personality profile; ${given.filter((g) => g.same).length} said it looked right`);
    const traits = new Map<string, number>();
    for (const g of given) {
      const t = String(g.added ?? "").trim();
      if (t) traits.set(t, (traits.get(t) ?? 0) + 1);
    }
    for (const [t, n] of [...traits.entries()].sort((x, y) => y[1] - x[1])) out.lines.push(`Added trait: ${t} (${n})`);
    if ((cfg.kept ?? []).length) out.lines.push(`Traits the facilitator kept: ${(cfg.kept ?? []).join(", ")}`);
    return;
  }

  if (kind === "choice") {
    const counts = new Map<string, number>();
    for (const r of ctx.rows) {
      const text = String((r.payload as { text?: unknown }).text ?? "").trim();
      if (!text) continue;
      counts.set(text, (counts.get(text) ?? 0) + 1);
      const note = String((r.payload as { note?: unknown }).note ?? "");
      addQuote(ctx, out, "note", r.attendee_id, note, `(${text})`);
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    for (const [option, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
      out.lines.push(`${option}: ${n} (${pct(n, total)})`);
    }
    const ranked = [...counts.values()].sort((a, b) => b - a);
    if (ranked.length > 1 && total >= SPLIT_MIN_RESPONDENTS && ranked[0] / total < 1 - SPLIT_MINORITY_SHARE) {
      out.flags.push("No clear majority: the room is split");
    }
    return;
  }

  if (kind === "scale") {
    const values: number[] = [];
    const byRole = new Map<string, number[]>();
    for (const r of ctx.rows) {
      const v = Number((r.payload as { value?: unknown }).value);
      if (!Number.isFinite(v)) continue;
      values.push(v);
      const role = ctx.roles.get(r.attendee_id);
      if (role) byRole.set(role, [...(byRole.get(role) ?? []), v]);
      addQuote(ctx, out, "note", r.attendee_id, String((r.payload as { note?: unknown }).note ?? ""), `(${v})`);
    }
    if (values.length) {
      const avg = values.reduce((a, b) => a + b, 0) / values.length;
      out.lines.push(
        `Average ${avg.toFixed(1)} of ${cfg.scaleMax ?? 5} (${cfg.minLabel ?? "low"} to ${cfg.maxLabel ?? "high"}), ${plural(values.length, "answer")}`
      );
      const dist = new Map<number, number>();
      for (const v of values) dist.set(v, (dist.get(v) ?? 0) + 1);
      out.lines.push(
        "Spread: " +
          [...dist.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([v, n]) => `${v}: ${n}`)
            .join(", ")
      );
      if (byRole.size > 1) {
        out.lines.push(
          "By role: " +
            [...byRole.entries()]
              .map(([role, vs]) => `${role} ${(vs.reduce((a, b) => a + b, 0) / vs.length).toFixed(1)} (n=${vs.length})`)
              .join(", ")
        );
      }
      if (Math.max(...values) - Math.min(...values) >= 3 && values.length >= SPLIT_MIN_RESPONDENTS) {
        out.flags.push("Wide spread of answers");
      }
    }
    return;
  }

  if (kind === "ranking") {
    const labels = labelMap(cfg.items);
    const score = new Map<string, number>();
    for (const r of ctx.rows) {
      const order = (r.payload as { order?: unknown }).order;
      if (!Array.isArray(order)) continue;
      order.forEach((id, i) => score.set(String(id), (score.get(String(id)) ?? 0) + (order.length - i)));
    }
    for (const [id, s] of [...score.entries()].sort((a, b) => b[1] - a[1])) {
      out.lines.push(`${labels.get(id) ?? id}: ${plural(s, "point")}`);
    }
    return;
  }

  if (kind === "wordbank") {
    const counts = new Map<string, number>();
    for (const r of ctx.rows) {
      const words = (r.payload as { words?: Record<string, string[]> }).words ?? {};
      for (const list of Object.values(words)) for (const w of list) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    out.lines.push(
      [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([w, n]) => `${w} (${n})`)
        .join(", ")
    );
    return;
  }

  // text / fill: the written answers are the evidence, kept verbatim.
  for (const r of ctx.rows) {
    const p = r.payload as { text?: unknown; audio?: unknown };
    const text = String(p.text ?? "").trim();
    if (!text || /^\(skipped\)$/i.test(text)) {
      skipped++;
      continue;
    }
    if (/^\(voice note\)$/i.test(text) || (p.audio && !text)) {
      voice++;
      continue;
    }
    addQuote(ctx, out, "", r.attendee_id, text);
  }
  if (skipped) out.flags.push(`${skipped} skipped`);
  if (voice) out.flags.push(`${voice} voice note${voice === 1 ? "" : "s"} not read (add manually if needed)`);
}

function pairs(ctx: Ctx, out: Built) {
  const list = ((ctx.ex.config as { pairs?: { id: string; left: string; right: string }[] }).pairs ?? []);
  for (const pair of list) {
    let left = 0;
    let right = 0;
    for (const r of ctx.rows) {
      const p = r.payload as { pairId?: string; choice?: string; note?: string };
      if (p.pairId !== pair.id) continue;
      if (p.choice === "left") left++;
      else if (p.choice === "right") right++;
      else continue;
      addQuote(ctx, out, pair.id, r.attendee_id, p.note ?? "", `(${p.choice === "left" ? pair.left : pair.right})`);
    }
    const total = left + right;
    if (!total) continue;
    out.lines.push(`"${pair.left}" ${left} (${pct(left, total)}) vs "${pair.right}" ${right} (${pct(right, total)})`);
    if (isSplit(left, right)) out.flags.push(`Split: "${pair.left}" vs "${pair.right}"`);
  }
  // The single note people can add under all the pairs (saved without a pairId).
  for (const r of ctx.rows) {
    const p = r.payload as { pairId?: string; note?: string };
    if (!p.pairId && p.note) addQuote(ctx, out, "note", r.attendee_id, p.note, "(on the word pairs)");
  }
}

function pointAllocation(ctx: Ctx, out: Built) {
  const cfg = ctx.ex.config as { items?: { id: string; label: string }[]; totalPoints?: number };
  const labels = labelMap(cfg.items);
  const totals = new Map<string, number>();
  let respondents = 0;
  for (const r of ctx.rows) {
    const allocations = (r.payload as { allocations?: { itemId: string; points: number }[] }).allocations;
    if (!Array.isArray(allocations)) continue;
    respondents++;
    for (const a of allocations) totals.set(a.itemId, (totals.get(a.itemId) ?? 0) + (Number(a.points) || 0));
  }
  const grand = [...totals.values()].reduce((a, b) => a + b, 0);
  out.lines.push(`${plural(respondents, "person", "people")} each spread ${cfg.totalPoints ?? 100} points`);
  for (const [id, pts] of [...totals.entries()].sort((a, b) => b[1] - a[1])) {
    out.lines.push(`${labels.get(id) ?? id}: ${plural(pts, "point")} (${pct(pts, grand)} of all points)`);
  }
}

function priorityRanking(ctx: Ctx, out: Built) {
  const labels = labelMap((ctx.ex.config as { items?: unknown }).items);
  const score = new Map<string, number>();
  const firsts = new Map<string, number>();
  for (const r of ctx.rows) {
    const order = (r.payload as { order?: unknown }).order;
    if (!Array.isArray(order)) continue;
    order.forEach((id, i) => score.set(String(id), (score.get(String(id)) ?? 0) + (order.length - i)));
    if (order[0]) firsts.set(String(order[0]), (firsts.get(String(order[0])) ?? 0) + 1);
  }
  [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([id, s], i) => {
      out.lines.push(`#${i + 1} ${labels.get(id) ?? id}: ${plural(s, "point")}, ranked first by ${firsts.get(id) ?? 0}`);
    });
}

function perceptualMap(ctx: Ctx, out: Built) {
  const cfg = ctx.ex.config as {
    xAxis?: { left: string; right: string };
    yAxis?: { bottom: string; top: string };
    competitors?: { id: string; name: string }[];
  };
  const names = labelMap(cfg.competitors, "name");
  const pts = new Map<string, { x: number; y: number }[]>();
  for (const r of ctx.rows) {
    const placements = (r.payload as { placements?: { competitorId: string; x: number; y: number }[] }).placements;
    if (!Array.isArray(placements)) continue;
    for (const p of placements) pts.set(p.competitorId, [...(pts.get(p.competitorId) ?? []), { x: p.x, y: p.y }]);
  }
  const xl = cfg.xAxis ?? { left: "left", right: "right" };
  const yl = cfg.yAxis ?? { bottom: "bottom", top: "top" };
  out.lines.push(`Across: ${xl.left} (0) to ${xl.right} (1). Up: ${yl.bottom} (0) to ${yl.top} (1)`);
  for (const [id, list] of pts) {
    const mx = list.reduce((a, p) => a + p.x, 0) / list.length;
    const my = list.reduce((a, p) => a + p.y, 0) / list.length;
    const spread = Math.sqrt(list.reduce((a, p) => a + (p.x - mx) ** 2 + (p.y - my) ** 2, 0) / list.length);
    out.lines.push(
      `${names.get(id) ?? id}: across ${mx.toFixed(2)}, up ${my.toFixed(2)} (agreement ${spread < 0.15 ? "high" : spread < 0.3 ? "medium" : "low"}, n=${list.length})`
    );
    if (spread >= 0.3 && list.length >= SPLIT_MIN_RESPONDENTS) out.flags.push(`Room disagrees on where ${names.get(id) ?? id} sits`);
  }
}

function reactions(
  ctx: Ctx,
  out: Built,
  key: "imageId" | "itemId",
  listKey: "images" | "stages"
) {
  const cfg = ctx.ex.config as {
    images?: { id: string; label?: string; url?: string }[];
    stages?: { id: string; label: string }[];
    upLabel?: string;
    downLabel?: string;
  };
  const list = (cfg[listKey] ?? []) as { id: string; label?: string }[];
  if (listKey === "images") addConfigImages(out, cfg.images as { url?: string; label?: string; mediaType?: string }[], "Image");
  const up = cfg.upLabel || "Up";
  const down = cfg.downLabel || "Down";
  for (const item of list) {
    let u = 0;
    let d = 0;
    for (const r of ctx.rows) {
      const p = r.payload as { imageId?: string; itemId?: string; reaction?: string; note?: string };
      if (p[key] !== item.id) continue;
      if (p.reaction === "up") u++;
      else if (p.reaction === "down") d++;
      else continue;
      addQuote(ctx, out, item.id, r.attendee_id, p.note ?? "", `(${p.reaction === "up" ? up : down} on "${item.label ?? item.id}")`);
    }
    if (!u && !d) continue;
    out.lines.push(`${item.label ?? item.id}: ${up} ${u}, ${down} ${d}`);
    if (isSplit(u, d)) out.flags.push(`Split: ${item.label ?? item.id}`);
  }
}

function sacredCows(ctx: Ctx, out: Built) {
  const labels = labelMap((ctx.ex.config as { items?: unknown }).items);
  const tally = new Map<string, { keep: number; flexible: number; kill: number }>();
  for (const r of ctx.rows) {
    const p = r.payload as { itemId?: string; verdict?: "keep" | "flexible" | "kill" };
    if (!p.itemId || !p.verdict) continue;
    const t = tally.get(p.itemId) ?? { keep: 0, flexible: 0, kill: 0 };
    t[p.verdict]++;
    tally.set(p.itemId, t);
  }
  for (const [id, t] of tally) {
    out.lines.push(`${labels.get(id) ?? id}: Keep ${t.keep}, Flexible ${t.flexible}, Kill ${t.kill}`);
    const total = t.keep + t.flexible + t.kill;
    if (total >= SPLIT_MIN_RESPONDENTS && Math.max(t.keep, t.flexible, t.kill) / total < 0.6) {
      out.flags.push(`No agreement on ${labels.get(id) ?? id}`);
    }
  }
}

function colours(ctx: Ctx, out: Built) {
  const swatches = labelMap((ctx.ex.config as { swatches?: unknown }).swatches);
  const right = new Map<string, number>();
  const wrong = new Map<string, number>();
  for (const r of ctx.rows) {
    const p = r.payload as { right?: string[]; wrong?: string[] };
    for (const id of p.right ?? []) right.set(id, (right.get(id) ?? 0) + 1);
    for (const id of p.wrong ?? []) wrong.set(id, (wrong.get(id) ?? 0) + 1);
  }
  for (const [id, name] of swatches) out.lines.push(`${name}: right ${right.get(id) ?? 0}, wrong ${wrong.get(id) ?? 0}`);
}

function gallerySort(ctx: Ctx, out: Built) {
  const cfg = ctx.ex.config as { images?: { id: string; label?: string }[]; buckets?: { id: string; label: string }[] };
  const buckets = labelMap(cfg.buckets);
  addConfigImages(out, cfg.images as { url?: string; label?: string }[], "Image");
  for (const img of cfg.images ?? []) {
    const counts = new Map<string, number>();
    for (const r of ctx.rows) {
      const p = r.payload as { imageId?: string; bucketId?: string };
      if (p.imageId === img.id && p.bucketId) counts.set(p.bucketId, (counts.get(p.bucketId) ?? 0) + 1);
    }
    if (!counts.size) continue;
    out.lines.push(
      `${img.label ?? img.id}: ` + [...counts.entries()].map(([b, n]) => `${buckets.get(b) ?? b} ${n}`).join(", ")
    );
  }
}

function galleryChoice(ctx: Ctx, out: Built) {
  const cfg = ctx.ex.config as { images?: { id: string; label?: string }[]; prompt?: string };
  const names = new Map((cfg.images ?? []).map((i) => [i.id, i.label ?? i.id]));
  addConfigImages(out, cfg.images as { url?: string; label?: string }[], "Option");
  const counts = new Map<string, number>();
  for (const r of ctx.rows) {
    const p = r.payload as { imageId?: string; note?: string };
    if (!p.imageId) continue;
    counts.set(p.imageId, (counts.get(p.imageId) ?? 0) + 1);
    addQuote(ctx, out, "note", r.attendee_id, p.note ?? "", `(${names.get(p.imageId)})`);
  }
  for (const [id, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) out.lines.push(`${names.get(id) ?? id}: ${plural(n, "pick")}`);
}

function references(ctx: Ctx, out: Built) {
  let count = 0;
  for (const r of ctx.rows) {
    const refs = (r.payload as { references?: { link?: string; name?: string; url?: string; why?: string }[] }).references;
    if (!Array.isArray(refs)) continue;
    refs.forEach((ref, i) => {
      count++;
      const what = ref.name ? ref.name : ref.link ? ref.link : ref.url ? "(uploaded image)" : "(reference)";
      const why = String(ref.why ?? "").trim();
      const image = isOwnStorageUrl(ref.url) ? ref.url : undefined;
      if (image && !out.images.some((x) => x.url === image)) out.images.push({ url: image, label: "Uploaded reference image" });
      const before = out.quotes.length;
      if (why && !PLACEHOLDER.test(why)) addQuote(ctx, out, String(i), r.attendee_id, why, `${what}:`);
      else out.lines.push(`${what}`);
      if (image && out.quotes.length > before) out.quotes[out.quotes.length - 1].imageUrl = image;
    });
  }
  out.lines.unshift(`${plural(count, "reference")} shared`);
}

function ratingMatrix(ctx: Ctx, out: Built) {
  const cfg = ctx.ex.config as { competitors?: unknown; traits?: unknown };
  const comps = labelMap(cfg.competitors, "name");
  const traits = labelMap(cfg.traits);
  const sums = new Map<string, { total: number; n: number }>();
  for (const r of ctx.rows) {
    const ratings = (r.payload as { ratings?: { competitorId: string; traitId: string; value: number }[] }).ratings;
    for (const x of ratings ?? []) {
      const k = `${x.competitorId}|${x.traitId}`;
      const s = sums.get(k) ?? { total: 0, n: 0 };
      s.total += x.value;
      s.n++;
      sums.set(k, s);
    }
  }
  for (const [c, cname] of comps) {
    out.lines.push(
      `${cname}: ` +
        [...traits.entries()]
          .map(([t, tname]) => {
            const s = sums.get(`${c}|${t}`);
            return s ? `${tname} ${(s.total / s.n).toFixed(1)}` : null;
          })
          .filter(Boolean)
          .join(", ")
    );
  }
}

function keepCut(ctx: Ctx, out: Built) {
  for (const r of ctx.rows) {
    const p = r.payload as { keep?: string; cut?: string };
    addQuote(ctx, out, "keep", r.attendee_id, p.keep ?? "", "(Keep)");
    addQuote(ctx, out, "cut", r.attendee_id, p.cut ?? "", "(Cut)");
  }
}
