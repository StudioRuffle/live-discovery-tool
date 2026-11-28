"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator } from "@/app/facilitator/actions";

// Switch one item on or off for the Present deck of a live discovery. The list of
// switched-off ids lives in a facilitator-only "present_settings" item (created the
// first time it's needed), so editing an item never loses its setting.
export async function setShownInPresent(discoveryId: string, exerciseId: string, show: boolean) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: discovery } = await supabase.from("discoveries").select("id, session_id, delivery").eq("id", discoveryId).single();
  if (!discovery) throw new Error("Discovery not found");

  const { data: rows } = await supabase
    .from("exercises")
    .select("id, type, phase, position, config")
    .eq("discovery_id", discoveryId)
    .order("position", { ascending: true });
  const items = rows ?? [];
  const settings = items.find((e) => e.type === "question" && (e.config as { kind?: string })?.kind === "present_settings");

  const current = new Set<string>(Array.isArray((settings?.config as { hidden?: unknown })?.hidden) ? ((settings!.config as { hidden: string[] }).hidden) : []);
  if (show) current.delete(exerciseId);
  else current.add(exerciseId);
  const hidden = [...current];

  if (settings) {
    const { error } = await supabase
      .from("exercises")
      .update({ config: { ...(settings.config as Record<string, unknown>), hidden } })
      .eq("id", settings.id);
    if (error) throw new Error(error.message);
  } else {
    if (show) return; // nothing hidden yet, nothing to undo
    const phase = items.find((e) => e.phase)?.phase ?? "north_star";
    const position = Math.min(0, ...items.map((e) => e.position)) - 20;
    const { error } = await supabase.from("exercises").insert({
      session_id: discovery.session_id,
      discovery_id: discoveryId,
      type: "question",
      position,
      phase,
      delivery: discovery.delivery,
      reveal_state: "revealed",
      config: { kind: "present_settings", text: "Present settings", hidden },
    });
    if (error) throw new Error(error.message);
  }
  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}
