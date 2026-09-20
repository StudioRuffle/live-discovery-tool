import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { GallerySortResponsePayload } from "@/lib/types";

// Shared by moodboard_sort and dos_and_donts (isGallerySortType) - counts
// how many times each image landed in each bucket.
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

  const counts: Record<string, Record<string, number>> = {};

  for (const row of data ?? []) {
    const payload = row.payload as GallerySortResponsePayload;
    if (!payload?.imageId || !payload.bucketId) continue;
    counts[payload.imageId] ??= {};
    counts[payload.imageId][payload.bucketId] = (counts[payload.imageId][payload.bucketId] ?? 0) + 1;
  }

  return NextResponse.json({ counts, total: data?.length ?? 0 });
}
