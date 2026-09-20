import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { StageReactionResponsePayload } from "@/lib/types";

// Same up/down+note tally shape as visual-reaction-results, keyed by
// stage id (`itemId`) instead of `imageId`.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ exerciseId: string }> }
) {
  if (!(await isFacilitatorAuthed())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { exerciseId } = await params;
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("responses")
    .select("payload, submitted_at")
    .eq("exercise_id", exerciseId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const counts: Record<string, { up: number; down: number }> = {};
  const notes: { stageId: string; note: string; submittedAt: string }[] = [];

  for (const row of data ?? []) {
    const payload = row.payload as StageReactionResponsePayload;
    if (!payload?.itemId) continue;
    counts[payload.itemId] ??= { up: 0, down: 0 };
    counts[payload.itemId][payload.reaction] += 1;
    if (payload.note) {
      notes.push({ stageId: payload.itemId, note: payload.note, submittedAt: row.submitted_at as string });
    }
  }

  return NextResponse.json({ counts, notes, total: data?.length ?? 0 });
}
