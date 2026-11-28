"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator } from "@/app/facilitator/actions";

// Saves the lines a poster vote runs on. A wall with a pool has no writing stage, so
// a wall still sitting on "write" moves to the vote.
export async function savePool(exerciseId: string, pool: { id: string; text: string; tone?: string }[], poolSourceId?: string) {
  await requireFacilitator();
  const clean = pool
    .map((l) => {
      const tone = l.tone ? String(l.tone).trim().slice(0, 24) : "";
      return { id: String(l.id), text: String(l.text).trim().slice(0, 200), ...(tone ? { tone } : {}) };
    })
    .filter((l) => l.id && l.text)
    .slice(0, 24);
  const supabase = createAdminClient();
  const { data, error: fetchError } = await supabase.from("exercises").select("config, session_id").eq("id", exerciseId).single();
  if (fetchError || !data) throw new Error(fetchError?.message ?? "Exercise not found");
  const config = data.config as Record<string, unknown>;
  const next = {
    ...config,
    pool: clean,
    poolSourceId: poolSourceId || config.poolSourceId,
    ...(clean.length > 0 && (config.stage ?? "write") === "write" ? { stage: "vote" } : {}),
  };
  const { error } = await supabase.from("exercises").update({ config: next }).eq("id", exerciseId);
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/sessions/${data.session_id as string}`);
}
