"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFacilitator } from "../../actions";
import { PRE_DISCOVERY_TEMPLATE, LIVE_DISCOVERY_TEMPLATE, type TemplateItem } from "@/lib/discovery-templates";
import type { Delivery } from "@/lib/types";

// Scoped to one session (not discovery-wide like nextExercisePosition) -
// there is no discovery yet to scope to, since this creates one.
async function nextDiscoveryPosition(
  supabase: ReturnType<typeof createAdminClient>,
  sessionId: string
): Promise<number> {
  const { data, error } = await supabase
    .from("discoveries")
    .select("position")
    .eq("session_id", sessionId)
    .order("position", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.position ?? -1) + 1;
}

// Shared by both buttons below - creates a new discovery, then batch-
// inserts every template item as a real exercises row in one `.insert()`
// call, same precedent as duplicateSession (generate the discovery id up
// front, one array insert, no RPC/transaction wrapper).
async function buildDiscoveryFromTemplate(
  sessionId: string,
  name: string,
  delivery: Delivery,
  template: TemplateItem[]
) {
  await requireFacilitator();
  const supabase = createAdminClient();

  const discoveryId = crypto.randomUUID();
  const position = await nextDiscoveryPosition(supabase, sessionId);

  const { error: discoveryError } = await supabase.from("discoveries").insert({
    id: discoveryId,
    session_id: sessionId,
    name,
    delivery,
    position,
  });
  if (discoveryError) throw new Error(discoveryError.message);

  const { error: exercisesError } = await supabase.from("exercises").insert(
    template.map((item, index) => ({
      session_id: sessionId,
      discovery_id: discoveryId,
      type: item.type,
      position: index,
      phase: item.phase,
      intro_text: item.intro_text ?? null,
      delivery,
      config: item.config,
    }))
  );
  if (exercisesError) throw new Error(exercisesError.message);

  revalidatePath(`/facilitator/sessions/${sessionId}`);
}

// The standard 25-item async discovery, ready to send to a client - see
// lib/discovery-templates.ts for the exact content and PRE_DISCOVERY_TEMPLATE's
// source (the published discovery-template artifact).
export async function buildPreDiscoveryTemplate(formData: FormData) {
  const sessionId = String(formData.get("session_id") ?? "");
  if (!sessionId) return;
  await buildDiscoveryFromTemplate(sessionId, "Pre-Discovery", "async", PRE_DISCOVERY_TEMPLATE);
}

// The live-call-only follow-up tools named in the discovery template's
// closing note - run together with a facilitator in the room.
export async function buildLiveDiscoveryTemplate(formData: FormData) {
  const sessionId = String(formData.get("session_id") ?? "");
  if (!sessionId) return;
  await buildDiscoveryFromTemplate(sessionId, "Live Discovery", "live", LIVE_DISCOVERY_TEMPLATE);
}
