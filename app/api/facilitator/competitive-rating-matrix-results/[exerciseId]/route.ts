import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CompetitiveRatingMatrixResponsePayload } from "@/lib/types";

// Averages each competitor x trait cell across every respondent.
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
    .select("payload")
    .eq("exercise_id", exerciseId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const sums: Record<string, number> = {};
  const counts: Record<string, number> = {};

  for (const row of data ?? []) {
    const payload = row.payload as CompetitiveRatingMatrixResponsePayload;
    for (const rating of payload?.ratings ?? []) {
      const key = `${rating.competitorId}:${rating.traitId}`;
      sums[key] = (sums[key] ?? 0) + rating.value;
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }

  const averages: Record<string, number> = {};
  for (const key of Object.keys(sums)) {
    averages[key] = sums[key] / counts[key];
  }

  return NextResponse.json({ averages, respondents: data?.length ?? 0 });
}
