import { createAdminClient } from "@/lib/supabase/admin";
import type { Evidence } from "@/lib/brand/evidence";
import { fontResponse } from "@/lib/brand/theme-server";

// An uploaded brand font for a shared strategy. Only served for a live share
// link, and only the font of the project that link belongs to.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; slot: string }> }) {
  const { token, slot } = await params;
  if ((slot !== "display" && slot !== "body") || !/^[A-Za-z0-9_-]{20,80}$/.test(token)) return new Response("Not found", { status: 404 });
  const supabase = createAdminClient();
  const { data: strategy } = await supabase.from("brand_strategies").select("project_id, evidence").eq("evidence->>shareToken", token).maybeSingle();
  if (!strategy || (strategy.evidence as Evidence).shareToken !== token) return new Response("Not found", { status: 404 });
  const res = await fontResponse(supabase, strategy.project_id as string, slot);
  return res ?? new Response("Not found", { status: 404 });
}
