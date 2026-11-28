import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  findMoments,
  rolesFrom,
  type Moment,
  type MomentExercise,
  type MomentPerson,
  type MomentResponse,
} from "./moments";

export interface MomentSelection {
  id: string;
  include: boolean;
}

export interface LoadedMoments {
  sourceName: string | null;
  // A live source (an earlier workshop) makes these a recap rather than pre-discovery moments.
  sourceIsLive: boolean;
  people: MomentPerson[];
  // Every moment the finder found, best first.
  candidates: Moment[];
  // The facilitator's list: saved choices first (in their order), then anything new, unkept.
  selection: MomentSelection[];
  hasSaved: boolean;
}

const DEFAULT_KEPT = 5;

// Reads a "moments" item, finds the moments in its source pre-discovery's answers,
// and merges them with whatever the facilitator has already kept or dropped.
export async function loadMoments(momentsExerciseId: string): Promise<LoadedMoments> {
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("id, config").eq("id", momentsExerciseId).single();
  const cfg = (ex?.config ?? {}) as { sourceDiscoveryId?: string; extraSourceDiscoveryIds?: string[]; focusExerciseIds?: string[]; moments?: MomentSelection[] };
  const empty: LoadedMoments = { sourceName: null, sourceIsLive: false, people: [], candidates: [], selection: [], hasSaved: false };
  const sourceIds = [cfg.sourceDiscoveryId, ...(cfg.extraSourceDiscoveryIds ?? [])].filter((id): id is string => Boolean(id));
  if (sourceIds.length === 0) return empty;

  // Every source (a pre-discovery, an earlier workshop) is read the same way and the
  // moments are pooled, best first.
  const names: string[] = [];
  const people: MomentPerson[] = [];
  const candidates: Moment[] = [];
  let allLive = true;
  for (const sourceId of sourceIds) {
    const { data: source } = await supabase
      .from("discoveries")
      .select("id, name, session_id, delivery, sessions(name)")
      .eq("id", sourceId)
      .single();
    if (!source) continue;
    const sessionName = (source.sessions as unknown as { name: string } | null)?.name;
    names.push(sessionName ? `${sessionName} · ${source.name}` : source.name);
    if (source.delivery !== "live") allLive = false;

    const { data: exercises } = await supabase
      .from("exercises")
      .select("id, type, position, phase, config")
      .eq("discovery_id", sourceId)
      .order("position", { ascending: true });
    const exerciseList = (exercises ?? []) as MomentExercise[];

    const { data: attendees } = await supabase.from("attendees").select("id, name").eq("session_id", source.session_id);
    const ids = exerciseList.map((e) => e.id);
    const { data: responses } = ids.length
      ? await supabase.from("responses").select("attendee_id, exercise_id, payload").in("exercise_id", ids)
      : { data: [] as MomentResponse[] };
    const responseList = (responses ?? []) as MomentResponse[];

    const roles = rolesFrom(exerciseList, responseList);
    const sourcePeople: MomentPerson[] = (attendees ?? []).map((a) => ({ id: a.id, name: a.name, role: roles.get(a.id) }));
    people.push(...sourcePeople.filter((p) => !people.some((q) => q.id === p.id)));
    candidates.push(...findMoments({ exercises: exerciseList, responses: responseList, people: sourcePeople }));
  }
  if (names.length === 0) return empty;
  candidates.sort((x, y) => y.score - x.score);
  // An evidence block can be about just a few of the source questions.
  const focus = cfg.focusExerciseIds?.length ? new Set(cfg.focusExerciseIds) : null;
  if (focus) {
    const keep = candidates.filter((c) => focus.has(c.exerciseId));
    candidates.length = 0;
    candidates.push(...keep);
  }

  const saved = cfg.moments;
  let selection: MomentSelection[];
  if (saved) {
    const known = new Set(candidates.map((c) => c.id));
    const kept = saved.filter((s) => known.has(s.id));
    const have = new Set(kept.map((s) => s.id));
    selection = [...kept, ...candidates.filter((c) => !have.has(c.id)).map((c) => ({ id: c.id, include: false }))];
  } else {
    // A focused block shows everything it found (up to a handful); an open one shows the top few.
    const limit = focus ? 4 : DEFAULT_KEPT;
    selection = candidates.map((c, i) => ({ id: c.id, include: i < limit }));
  }

  return {
    sourceIsLive: allLive,
    sourceName: names.join(" + "),
    people,
    candidates,
    selection,
    hasSaved: Boolean(saved),
  };
}

// Just the moments to show, in order.
export async function loadSelectedMoments(momentsExerciseId: string) {
  const loaded = await loadMoments(momentsExerciseId);
  const byId = new Map(loaded.candidates.map((c) => [c.id, c]));
  const moments = loaded.selection.filter((s) => s.include).map((s) => byId.get(s.id)).filter((m): m is Moment => Boolean(m));
  return { moments, people: loaded.people, sourceName: loaded.sourceName, sourceIsLive: loaded.sourceIsLive };
}
