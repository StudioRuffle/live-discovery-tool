import { createAdminClient } from "@/lib/supabase/admin";
import { logoResponse } from "@/lib/brand/logo";

// The saved client logo, for the preview on the project page. Under
// /facilitator, so the proxy already requires the facilitator's sign-in.
export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const res = await logoResponse(createAdminClient(), projectId);
  return res ?? new Response("Not found", { status: 404 });
}
