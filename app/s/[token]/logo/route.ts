import { createAdminClient } from "@/lib/supabase/admin";
import type { Evidence } from "@/lib/brand/evidence";
import { logoResponse } from "@/lib/brand/logo";

// The client's logo for a shared strategy. Only served for a live share link,
// and only the logo of the project that link belongs to.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return new Response("Not found", { status: 404 });
  const supabase = createAdminClient();
  const { data: strategy } = await supabase.from("brand_strategies").select("project_id, evidence").eq("evidence->>shareToken", token).maybeSingle();
  if (!strategy || (strategy.evidence as Evidence).shareToken !== token) return new Response("Not found", { status: 404 });
  const res = await logoResponse(supabase, strategy.project_id as string);
  return res ?? new Response("Not found", { status: 404 });
}
