import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

// A trash can for deleted sessions and discoveries. Deleting one writes a full snapshot of it (the rows, their
// exercises, attendees and responses) to a private Storage bucket, THEN removes the live rows. Uploaded images
// are left where they are, so a restore finds them. After 24 hours the snapshot and those images are removed
// for good. Nothing here needs a database change: the snapshot is just a file.

const TRASH_BUCKET = "trash";
const KEEP_MS = 24 * 60 * 60 * 1000;
const VISUAL_REACTION_BUCKET = "visual-reaction";
const ATTENDEE_REFERENCES_BUCKET = "attendee-references";
const GALLERY_TYPES = ["visual_reaction", "moodboard_sort", "dos_and_donts", "word_to_image_bridge", "typography_pairing"];

type Row = Record<string, unknown>;

export type TrashKind = "session" | "discovery";

export interface TrashMeta {
  key: string;
  kind: TrashKind;
  id: string;
  name: string;
  deletedAt: string;
  // Where it lived, so the list can say so and a restore knows what it needs to still exist.
  clientId?: string;
  clientName?: string;
  sessionId?: string;
  sessionName?: string;
  counts: { discoveries: number; exercises: number; responses: number };
}

interface Snapshot {
  meta: TrashMeta;
  session?: Row;
  attendees?: Row[];
  discoveries: Row[];
  exercises: Row[];
  responses: Row[];
  projectLinks?: Row[];
}

// --- reading --------------------------------------------------------------------------------------------------

// The REST API hands back at most 1000 rows a call, so anything that might be bigger is read in pages.
async function fetchAll(build: () => { range: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }> }): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function responsesFor(supabase: SupabaseClient, exerciseIds: string[]): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < exerciseIds.length; i += 40) {
    const chunk = exerciseIds.slice(i, i + 40);
    out.push(...(await fetchAll(() => supabase.from("responses").select("*").in("exercise_id", chunk).order("id"))));
  }
  return out;
}

// --- storage helpers --------------------------------------------------------------------------------------

async function ensureBucket(supabase: SupabaseClient) {
  const { error } = await supabase.storage.createBucket(TRASH_BUCKET, { public: false });
  if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(error.message);
}

async function putJson(supabase: SupabaseClient, path: string, value: unknown) {
  const { error } = await supabase.storage.from(TRASH_BUCKET).upload(path, Buffer.from(JSON.stringify(value)), {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw new Error(error.message);
}

async function getJson<T>(supabase: SupabaseClient, path: string): Promise<T> {
  const { data, error } = await supabase.storage.from(TRASH_BUCKET).download(path);
  if (error || !data) throw new Error(error?.message ?? "Couldn't read the trash file");
  return JSON.parse(await data.text()) as T;
}

async function removeFiles(supabase: SupabaseClient, key: string) {
  await supabase.storage.from(TRASH_BUCKET).remove([`${key}.json`, `${key}.meta.json`]);
}

// --- deleting into the trash ----------------------------------------------------------------------------

export async function moveToTrash(kind: TrashKind, id: string): Promise<void> {
  const supabase = createAdminClient();
  await ensureBucket(supabase);
  await purgeExpired(supabase);

  let snapshot: Snapshot;
  if (kind === "discovery") {
    const { data: discovery, error } = await supabase.from("discoveries").select("*").eq("id", id).single();
    if (error || !discovery) throw new Error(error?.message ?? "Discovery not found");
    const { data: session } = await supabase.from("sessions").select("id, name, client_id, clients(name)").eq("id", discovery.session_id).single();
    const exercises = await fetchAll(() => supabase.from("exercises").select("*").eq("discovery_id", id).order("id"));
    const responses = await responsesFor(supabase, exercises.map((e) => e.id as string));
    const client = (session?.clients as unknown as { name?: string } | null) ?? null;
    snapshot = {
      meta: {
        key: `discovery-${id}-${Date.now()}`,
        kind,
        id,
        name: String(discovery.name ?? "Discovery"),
        deletedAt: new Date().toISOString(),
        clientId: session?.client_id as string | undefined,
        clientName: client?.name,
        sessionId: discovery.session_id as string,
        sessionName: session?.name as string | undefined,
        counts: { discoveries: 1, exercises: exercises.length, responses: responses.length },
      },
      discoveries: [discovery],
      exercises,
      responses,
    };
  } else {
    const { data: session, error } = await supabase.from("sessions").select("*, clients(name)").eq("id", id).single();
    if (error || !session) throw new Error(error?.message ?? "Session not found");
    const { clients, ...sessionRow } = session as Row & { clients?: { name?: string } | null };
    const attendees = await fetchAll(() => supabase.from("attendees").select("*").eq("session_id", id).order("id"));
    const discoveries = await fetchAll(() => supabase.from("discoveries").select("*").eq("session_id", id).order("id"));
    const exercises = await fetchAll(() => supabase.from("exercises").select("*").eq("session_id", id).order("id"));
    const responses = await responsesFor(supabase, exercises.map((e) => e.id as string));
    const { data: links } = await supabase.from("brand_project_sessions").select("*").eq("session_id", id);
    snapshot = {
      meta: {
        key: `session-${id}-${Date.now()}`,
        kind,
        id,
        name: String(sessionRow.name ?? "Session"),
        deletedAt: new Date().toISOString(),
        clientId: sessionRow.client_id as string,
        clientName: clients?.name,
        counts: { discoveries: discoveries.length, exercises: exercises.length, responses: responses.length },
      },
      session: sessionRow,
      attendees,
      discoveries,
      exercises,
      responses,
      projectLinks: links ?? [],
    };
  }

  // The copy has to be safely stored before anything is removed.
  const { key } = snapshot.meta;
  await putJson(supabase, `${key}.json`, snapshot);
  await putJson(supabase, `${key}.meta.json`, snapshot.meta);

  const table = kind === "session" ? "sessions" : "discoveries";
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) {
    await removeFiles(supabase, key);
    throw new Error(error.message);
  }
}

// --- listing, restoring, purging --------------------------------------------------------------------------

export function hoursLeft(meta: TrashMeta): number {
  return Math.max(0, (new Date(meta.deletedAt).getTime() + KEEP_MS - Date.now()) / 3_600_000);
}

async function listKeys(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase.storage.from(TRASH_BUCKET).list("", { limit: 1000 });
  if (error) return []; // no bucket yet: nothing has ever been deleted
  return (data ?? []).map((f) => f.name).filter((n) => n.endsWith(".meta.json")).map((n) => n.replace(/\.meta\.json$/, ""));
}

export async function countTrash(): Promise<number> {
  return (await listKeys(createAdminClient())).length;
}

// Everything still inside its 24 hours, newest first. Anything past it is removed for good on the way.
export async function listTrash(): Promise<TrashMeta[]> {
  const supabase = createAdminClient();
  await purgeExpired(supabase);
  const keys = await listKeys(supabase);
  const metas = await Promise.all(keys.map((k) => getJson<TrashMeta>(supabase, `${k}.meta.json`).catch(() => null)));
  return metas.filter((m): m is TrashMeta => m !== null).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

async function purgeExpired(supabase: SupabaseClient) {
  const keys = await listKeys(supabase);
  for (const key of keys) {
    const meta = await getJson<TrashMeta>(supabase, `${key}.meta.json`).catch(() => null);
    if (!meta || hoursLeft(meta) <= 0) await purgeKey(supabase, key);
  }
}

// Removes the snapshot and the uploaded images it still pointed at.
async function purgeKey(supabase: SupabaseClient, key: string) {
  const snapshot = await getJson<Snapshot>(supabase, `${key}.json`).catch(() => null);
  if (snapshot) {
    const galleryPaths = snapshot.exercises
      .filter((e) => GALLERY_TYPES.includes(String(e.type)))
      .flatMap((e) => ((e.config as { images?: { path?: string }[] } | null)?.images ?? []).map((i) => i.path).filter((p): p is string => Boolean(p)));
    const referencePaths: string[] = [];
    for (const r of snapshot.responses) {
      const payload = (r.payload ?? {}) as { references?: { path?: string }[]; audio?: { path?: string } };
      for (const ref of payload.references ?? []) if (ref.path) referencePaths.push(ref.path);
      if (payload.audio?.path) referencePaths.push(payload.audio.path);
    }
    if (galleryPaths.length > 0) await supabase.storage.from(VISUAL_REACTION_BUCKET).remove(galleryPaths);
    if (referencePaths.length > 0) await supabase.storage.from(ATTENDEE_REFERENCES_BUCKET).remove(referencePaths);
  }
  await removeFiles(supabase, key);
}

export async function purgeNow(key: string): Promise<void> {
  await purgeKey(createAdminClient(), key);
}

async function insertAll(supabase: SupabaseClient, table: string, rows: Row[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from(table).upsert(rows.slice(i, i + 500), { ignoreDuplicates: true });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

// Puts a deleted session or discovery back exactly as it was. Returns where it landed, for the confirmation.
export async function restoreFromTrash(key: string): Promise<{ kind: TrashKind; name: string; sessionId: string; clientId?: string }> {
  const supabase = createAdminClient();
  const snapshot = await getJson<Snapshot>(supabase, `${key}.json`);
  const { meta } = snapshot;

  let sessionId: string;
  if (meta.kind === "session") {
    const { data: client } = await supabase.from("clients").select("id").eq("id", meta.clientId ?? "").maybeSingle();
    if (!client) throw new Error("The client this session belonged to has been deleted, so it can't be put back.");
    sessionId = meta.id;
    await insertAll(supabase, "sessions", [snapshot.session as Row]);
    await insertAll(supabase, "attendees", snapshot.attendees ?? []);
  } else {
    sessionId = meta.sessionId ?? "";
    const { data: session } = await supabase.from("sessions").select("id").eq("id", sessionId).maybeSingle();
    if (!session) throw new Error("The session this discovery belonged to has been deleted, so it can't be put back.");
  }

  await insertAll(supabase, "discoveries", snapshot.discoveries);
  await insertAll(supabase, "exercises", snapshot.exercises);

  // Answers only go back for people who still exist (someone may have been removed since).
  const { data: attendees } = await supabase.from("attendees").select("id").eq("session_id", sessionId);
  const present = new Set((attendees ?? []).map((a) => a.id as string));
  // `item_key` is generated by the database from the payload, so it can't be written back.
  const answers = snapshot.responses
    .filter((r) => present.has(r.attendee_id as string))
    .map((r) => {
      const { item_key: _generated, ...rest } = r;
      void _generated;
      return rest;
    });
  await insertAll(supabase, "responses", answers);

  if (meta.kind === "session" && (snapshot.projectLinks ?? []).length > 0) {
    const { data: projects } = await supabase.from("brand_projects").select("id");
    const alive = new Set((projects ?? []).map((p) => p.id as string));
    await insertAll(supabase, "brand_project_sessions", (snapshot.projectLinks ?? []).filter((l) => alive.has(l.project_id as string)));
  }

  await removeFiles(supabase, key);
  return { kind: meta.kind, name: meta.name, sessionId, clientId: meta.clientId };
}
