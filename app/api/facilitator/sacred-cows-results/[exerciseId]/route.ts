import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SacredCowsResponsePayload } from "@/lib/types";

// Tallies each item's Keep/Flexible/Kill verdicts across respondents.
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
    .select("attendee_id, payload")
    .eq("exercise_id", exerciseId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const counts: Record<string, { keep: number; flexible: number; kill: number }> = {};

  for (const row of data ?? []) {
    const payload = row.payload as SacredCowsResponsePayload;
    if (!payload?.itemId || !payload.verdict) continue;
    counts[payload.itemId] ??= { keep: 0, flexible: 0, kill: 0 };
    counts[payload.itemId][payload.verdict] += 1;
  }

  // `total` is verdict rows (one per item per person); `respondents` is the
  // number of distinct people, which is what the panel's count line means.
  const respondents = new Set((data ?? []).map((row) => row.attendee_id)).size;

  return NextResponse.json({ counts, total: data?.length ?? 0, respondents });
}
