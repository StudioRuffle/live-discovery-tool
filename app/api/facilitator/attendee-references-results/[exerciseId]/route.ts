import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AttendeeReferencesResponsePayload } from "@/lib/types";

// Respondent-major, same shape as question-results - each attendee
// uploaded their own images, so knowing who submitted what is the point,
// same reasoning as `question`.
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
    references: (row.payload as AttendeeReferencesResponsePayload)?.references ?? [],
    submittedAt: row.submitted_at as string,
  }));

  return NextResponse.json({ responses, respondents: responses.length });
}
