import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";

// The written answers to one earlier question, anonymous and shuffled, so a live
// wall can float them on screen while the room writes. Facilitator-only.
export async function GET(_request: Request, { params }: { params: Promise<{ exerciseId: string }> }) {
  if (!(await isFacilitatorAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { exerciseId } = await params;
  const supabase = createAdminClient();
  const { data } = await supabase.from("responses").select("payload").eq("exercise_id", exerciseId);
  const lines = (data ?? [])
    .map((r) => String((r.payload as { text?: unknown }).text ?? "").trim())
    .filter((t) => t && !/^\(skipped\)$/i.test(t) && !/^\(voice note\)$/i.test(t));
  return NextResponse.json({ lines }, { headers: { "Cache-Control": "no-store" } });
}
