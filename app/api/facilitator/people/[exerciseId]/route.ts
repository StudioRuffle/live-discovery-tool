import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { toPerson, type PeopleData } from "@/lib/live/people";

// Who is in the room and what each person answered for one exercise. Names
// stay on the facilitator's screen; attendees never see this.
export async function GET(_request: Request, { params }: { params: Promise<{ exerciseId: string }> }) {
  if (!(await isFacilitatorAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { exerciseId } = await params;
  const supabase = createAdminClient();

  const { data: ex } = await supabase.from("exercises").select("id, session_id, discovery_id, reveal_state").eq("id", exerciseId).single();
  if (!ex) return NextResponse.json({ error: "not found" }, { status: 404 });

  const [{ data: attendees }, { data: rows }, { data: discoveries }] = await Promise.all([
    supabase.from("attendees").select("id, name, joined_at").eq("session_id", ex.session_id).order("joined_at"),
    supabase.from("responses").select("attendee_id, payload").eq("exercise_id", exerciseId).limit(5000),
    supabase.from("discoveries").select("id").eq("session_id", ex.session_id),
  ]);

  // Colours follow join order across the whole session, so a person keeps
  // the same colour on every screen.
  const all = (attendees ?? []).map((a, i) => toPerson({ id: a.id as string, name: a.name as string }, i));

  // A session can hold several discoveries (a pre-session and a live one);
  // then only people who have answered something in this discovery are in the room.
  let people = all;
  if ((discoveries?.length ?? 0) > 1) {
    const { data: siblings } = await supabase.from("exercises").select("id").eq("discovery_id", ex.discovery_id);
    const ids = (siblings ?? []).map((s) => s.id as string);
    const { data: anyRows } = ids.length ? await supabase.from("responses").select("attendee_id").in("exercise_id", ids).limit(5000) : { data: [] };
    const active = new Set((anyRows ?? []).map((r) => r.attendee_id as string));
    people = all.filter((p) => active.has(p.id));
  }

  const data: PeopleData = {
    revealState: ex.reveal_state as "hidden" | "revealed",
    people,
    rows: (rows ?? []).map((r) => ({ attendeeId: r.attendee_id as string, payload: (r.payload ?? {}) as Record<string, unknown> })),
  };
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
