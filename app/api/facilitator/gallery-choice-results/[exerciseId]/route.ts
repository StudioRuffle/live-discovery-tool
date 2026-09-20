import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { GalleryChoiceResponsePayload } from "@/lib/types";

// Shared by word_to_image_bridge and typography_pairing (isGalleryChoiceType)
// - counts how many times each image was picked, plus any notes.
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

  const counts: Record<string, number> = {};
  const notes: { imageId: string; note: string; submittedAt: string }[] = [];

  for (const row of data ?? []) {
    const payload = row.payload as GalleryChoiceResponsePayload;
    if (!payload?.imageId) continue;
    counts[payload.imageId] = (counts[payload.imageId] ?? 0) + 1;
    if (payload.note) {
      notes.push({ imageId: payload.imageId, note: payload.note, submittedAt: row.submitted_at as string });
    }
  }

  return NextResponse.json({ counts, notes, total: data?.length ?? 0 });
}
