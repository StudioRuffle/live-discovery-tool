import { NextResponse } from "next/server";
import { isFacilitatorAuthed } from "@/lib/facilitator-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { QuestionItemConfig } from "@/lib/types";

// Feeds the poster-vote picker. With ?discoveryId it lists that discovery's written
// questions; with ?exerciseId it lists the written answers to one question, anonymous,
// each with its response id so a line can be picked once and kept. Facilitator-only.
export async function GET(request: Request) {
  if (!(await isFacilitatorAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const supabase = createAdminClient();
  const noStore = { headers: { "Cache-Control": "no-store" } };

  const discoveryId = url.searchParams.get("discoveryId");
  if (discoveryId) {
    const { data } = await supabase.from("exercises").select("id, type, position, config").eq("discovery_id", discoveryId).order("position");
    const questions = (data ?? [])
      .filter((e) => e.type === "question")
      .map((e) => ({ id: e.id as string, config: e.config as QuestionItemConfig }))
      .filter((e) => (e.config.kind ?? "text") === "text" && e.config.text)
      .map((e) => ({ id: e.id, text: e.config.text as string }));
    return NextResponse.json({ questions }, noStore);
  }

  const exerciseId = url.searchParams.get("exerciseId");
  if (exerciseId) {
    const { data } = await supabase.from("responses").select("id, payload").eq("exercise_id", exerciseId);
    const lines = (data ?? [])
      .map((r) => ({ id: r.id as string, text: String((r.payload as { text?: unknown }).text ?? "").trim() }))
      .filter((l) => l.text && !/^\(skipped\)$/i.test(l.text) && !/^\(voice note\)$/i.test(l.text));
    return NextResponse.json({ lines }, noStore);
  }

  return NextResponse.json({ error: "missing query" }, { status: 400 });
}
