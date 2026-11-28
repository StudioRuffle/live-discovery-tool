import { NextResponse } from "next/server";
import { loadProfile } from "@/lib/personality-server";

// The pre-discovery profile behind a personality question. Open to the room's phones as well as the big
// screen, so it only returns the room's own averaged answers, never names or individual answers.
export async function GET(_request: Request, { params }: { params: Promise<{ exerciseId: string }> }) {
  const { exerciseId } = await params;
  const loaded = await loadProfile(exerciseId);
  if (!loaded) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ profile: loaded.profile, kept: loaded.config.kept ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
