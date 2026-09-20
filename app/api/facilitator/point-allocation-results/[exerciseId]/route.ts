import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PointAllocationResponsePayload } from "@/lib/types";

// Sums points per item across every respondent - unlike priority_ranking's
// Borda count, points are already a direct weight, so a plain sum is the
// right aggregate.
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

  const totals: Record<string, number> = {};

  for (const row of data ?? []) {
    const payload = row.payload as PointAllocationResponsePayload;
    for (const allocation of payload?.allocations ?? []) {
      totals[allocation.itemId] = (totals[allocation.itemId] ?? 0) + allocation.points;
    }
  }

  return NextResponse.json({ totals, respondents: data?.length ?? 0 });
}
