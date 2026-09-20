import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ColourReactionResponsePayload } from "@/lib/types";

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

  const counts: Record<string, { right: number; wrong: number }> = {};

  for (const row of data ?? []) {
    const payload = row.payload as ColourReactionResponsePayload;
    for (const swatchId of payload?.right ?? []) {
      counts[swatchId] ??= { right: 0, wrong: 0 };
      counts[swatchId].right += 1;
    }
    for (const swatchId of payload?.wrong ?? []) {
      counts[swatchId] ??= { right: 0, wrong: 0 };
      counts[swatchId].wrong += 1;
    }
  }

  return NextResponse.json({ counts, respondents: data?.length ?? 0 });
}
