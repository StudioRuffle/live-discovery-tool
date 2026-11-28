"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator } from "@/app/facilitator/actions";

// Saves the facilitator's two choices on a personality profile: an edited summary line, and which of the
// traits the room added are kept. Merged into the item's config so nothing else on it is lost.
export async function savePersonality(exerciseId: string, patch: { summary?: string | null; kept?: string[] }) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("config").eq("id", exerciseId).single();
  if (!ex) throw new Error("Item not found");
  const config = { ...(ex.config as Record<string, unknown>) };
  if (patch.summary !== undefined) {
    const text = patch.summary?.trim();
    if (text) config.summary = text;
    else delete config.summary;
  }
  if (patch.kept !== undefined) config.kept = patch.kept.slice(0, 20);
  const { error } = await supabase.from("exercises").update({ config }).eq("id", exerciseId);
  if (error) throw new Error(error.message);
}
