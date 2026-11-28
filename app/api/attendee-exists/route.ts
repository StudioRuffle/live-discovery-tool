import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Whether a person this browser remembers still exists in the session. The facilitator can delete an
// attendee, and a browser that still holds their id would then fail to save every answer. Anyone can ask,
// but the answer is only yes or no for an id nobody can guess, and anything unclear says yes so a hiccup never signs someone out.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const sessionId = url.searchParams.get("session") ?? "";
  if (!UUID.test(id) || !UUID.test(sessionId)) return NextResponse.json({ exists: true });
  const { data, error } = await createAdminClient().from("attendees").select("id").eq("id", id).eq("session_id", sessionId).maybeSingle();
  if (error) return NextResponse.json({ exists: true });
  return NextResponse.json({ exists: Boolean(data) });
}
