"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { COMMENT_COLUMNS, COMMENT_TABLE, MAX_BODY, loadComments, toComment, type StrategyComment } from "@/lib/brand/comments";
import { requireFacilitator } from "../actions";

export async function listStrategyComments(strategyId: string): Promise<StrategyComment[] | null> {
  await requireFacilitator();
  return loadComments(createAdminClient(), strategyId);
}

export async function replyToComment(input: { strategyId: string; target: string; body: string }): Promise<{ ok: boolean; comment?: StrategyComment; error?: string }> {
  await requireFacilitator();
  const body = String(input.body ?? "").trim();
  if (!body || body.length > MAX_BODY) return { ok: false, error: `Write a reply of up to ${MAX_BODY} characters.` };
  const { data, error } = await createAdminClient()
    .from(COMMENT_TABLE)
    .insert({ strategy_id: input.strategyId, target: input.target, author: "Studio Ruffle", body, from_team: true })
    .select(COMMENT_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Couldn't save the reply." };
  return { ok: true, comment: toComment(data) };
}

// Resolving closes everything open on one item.
export async function resolveComments(input: { strategyId: string; ids: string[]; resolved: boolean }): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  const { error } = await createAdminClient()
    .from(COMMENT_TABLE)
    .update({ resolved_at: input.resolved ? new Date().toISOString() : null })
    .eq("strategy_id", input.strategyId)
    .in("id", input.ids);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteComment(input: { strategyId: string; id: string }): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  const { error } = await createAdminClient().from(COMMENT_TABLE).delete().eq("strategy_id", input.strategyId).eq("id", input.id);
  return error ? { ok: false, error: error.message } : { ok: true };
}
