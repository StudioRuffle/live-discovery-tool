import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { QuestionItemResponsePayload } from "@/lib/types";

// One response row per attendee for a single `type: "question"` exercise
// (post-unification - each question is now its own row, so this is the
// per-question equivalent of the old bundled questionnaire-results route).
// Names the respondent, same as that old route - knowing who said what is
// the point of a question, unlike the anonymous-by-design live exercises.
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
    .select("attendee_id, payload, submitted_at, attendees(name)")
    .eq("exercise_id", exerciseId)
    .order("submitted_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const responses = (data ?? []).map((row) => ({
    attendeeId: row.attendee_id as string,
    attendeeName: (row.attendees as unknown as { name: string } | null)?.name ?? "Anonymous",
    answer: row.payload as QuestionItemResponsePayload,
    submittedAt: row.submitted_at as string,
  }));

  return NextResponse.json({ responses, respondents: responses.length });
}
