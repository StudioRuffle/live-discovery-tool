import { createAdminClient } from "@/lib/supabase/admin";
import { fontResponse } from "@/lib/brand/theme-server";

// The saved uploaded font, for the preview on the project page. Under
// /facilitator, so the proxy already requires the facilitator's sign-in.
export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string; slot: string }> }) {
  const { projectId, slot } = await params;
  if (slot !== "display" && slot !== "body") return new Response("Not found", { status: 404 });
  const res = await fontResponse(createAdminClient(), projectId, slot);
  return res ?? new Response("Not found", { status: 404 });
}
