"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator } from "@/app/facilitator/actions";
import type { MomentSelection } from "@/lib/live/moments-server";

// An "opening moments" item is a facilitator-only item (kind "moments") at the very
// front of a live discovery. Attendees never see it; it shows in Present mode.
export async function createMomentsItem(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const sourceDiscoveryId = String(formData.get("source_discovery_id") ?? "");
  const phase = String(formData.get("phase") ?? "") || null;
  if (!discoveryId || !sourceDiscoveryId) return;
  await insertFacilitatorItem(discoveryId, phase, { kind: "moments", text: "Evidence", sourceDiscoveryId });
}

// An "agreed" step: where Present asks the room to settle on one sentence.
export async function createAgreedItem(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const phase = String(formData.get("phase") ?? "") || null;
  const text = String(formData.get("text") ?? "").trim();
  if (!discoveryId || !text) return;
  await insertFacilitatorItem(discoveryId, phase, { kind: "agreed", text });
}

// A hold screen: phones that reach it wait there, with this message, until the facilitator releases the room
// from Present (the same Reveal control the answer screens use). Starts held.
export async function createHoldItem(formData: FormData) {
  await requireFacilitator();
  const discoveryId = String(formData.get("discovery_id") ?? "");
  const phase = String(formData.get("phase") ?? "") || null;
  const text = String(formData.get("text") ?? "").trim() || "Thanks. Let's wait for the room to finish, then we'll talk it through.";
  if (!discoveryId) return;
  await insertFacilitatorItem(discoveryId, phase, { kind: "hold", text }, "hidden");
}

export async function updateAgreedLabel(exerciseId: string, text: string) {
  await requireFacilitator();
  const label = text.trim();
  if (!label) return;
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("session_id, config").eq("id", exerciseId).single();
  if (!ex) throw new Error("Item not found");
  const { error } = await supabase.from("exercises").update({ config: { ...(ex.config as Record<string, unknown>), text: label } }).eq("id", exerciseId);
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/sessions/${ex.session_id}`);
}

// Adds a facilitator-only item at the end of the discovery's order, in the given phase.
async function insertFacilitatorItem(discoveryId: string, phase: string | null, config: Record<string, unknown>, revealState: "hidden" | "revealed" = "revealed") {
  const supabase = createAdminClient();
  const { data: discovery } = await supabase.from("discoveries").select("id, session_id, delivery").eq("id", discoveryId).single();
  if (!discovery) throw new Error("Discovery not found");
  const { data: existing } = await supabase.from("exercises").select("position").eq("discovery_id", discoveryId);
  const position = Math.max(0, ...(existing ?? []).map((e) => e.position)) + 1;
  const { error } = await supabase.from("exercises").insert({
    session_id: discovery.session_id,
    discovery_id: discoveryId,
    type: "question",
    position,
    phase,
    delivery: discovery.delivery,
    reveal_state: revealState,
    config,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/sessions/${discovery.session_id}`);
}

export async function saveMoments(exerciseId: string, selection: MomentSelection[]) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("session_id, config").eq("id", exerciseId).single();
  if (!ex) throw new Error("Item not found");
  const config = { ...(ex.config as Record<string, unknown>), moments: selection };
  const { error } = await supabase.from("exercises").update({ config }).eq("id", exerciseId);
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/sessions/${ex.session_id}`);
}

export async function removeMomentsItem(exerciseId: string) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("session_id").eq("id", exerciseId).single();
  const { error } = await supabase.from("exercises").delete().eq("id", exerciseId);
  if (error) throw new Error(error.message);
  if (ex) revalidatePath(`/facilitator/sessions/${ex.session_id}`);
}

// Extra discoveries to pull moments from, on top of the main source.
export async function setExtraMomentSources(exerciseId: string, extraIds: string[]) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("session_id, config").eq("id", exerciseId).single();
  if (!ex) throw new Error("Item not found");
  const config = { ...(ex.config as Record<string, unknown>), extraSourceDiscoveryIds: extraIds };
  const { error } = await supabase.from("exercises").update({ config }).eq("id", exerciseId);
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/sessions/${ex.session_id}`);
}

// The sentence the room settled on, typed in at an "agreed" step in Present.
export async function saveAgreed(exerciseId: string, text: string) {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("config").eq("id", exerciseId).single();
  if (!ex) throw new Error("Item not found");
  const config = { ...(ex.config as Record<string, unknown>), agreed: text.trim() };
  const { error } = await supabase.from("exercises").update({ config }).eq("id", exerciseId);
  if (error) throw new Error(error.message);
}
