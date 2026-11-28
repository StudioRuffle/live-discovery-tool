import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { loadMoments } from "@/lib/live/moments-server";

// The moments the finder has found for one "opening moments" item, plus the
// facilitator's current kept / dropped list, for the prep panel.
export async function GET(_request: Request, { params }: { params: Promise<{ exerciseId: string }> }) {
  if (!(await isFacilitatorAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { exerciseId } = await params;
  return NextResponse.json(await loadMoments(exerciseId), { headers: { "Cache-Control": "no-store" } });
}
