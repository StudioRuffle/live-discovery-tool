"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { ARCHIVE_ID, COMMENT_COLUMNS, COMMENT_TABLE, MAX_BODY, loadArchive, loadComments, toComment, type StrategyComment } from "@/lib/brand/comments";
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

// Clears every resolved comment off the page (the client's too) into the archive.
export async function archiveResolved(strategyId: string): Promise<{ ok: boolean; error?: string; ids?: string[]; archived?: StrategyComment[] }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data, error } = await supabase.from(COMMENT_TABLE).select(COMMENT_COLUMNS).eq("strategy_id", strategyId).not("resolved_at", "is", null).order("created_at");
  if (error) return { ok: false, error: error.message };
  const resolved = (data ?? []).map(toComment);
  const before = await loadArchive(supabase, strategyId);
  const ids = resolved.map((c) => c.id);
  const archived = [...before.filter((c) => !ids.includes(c.id)), ...resolved];
  if (!ids.length) return { ok: true, ids, archived };
  // Saved to the archive first, so nothing is lost if the second step fails.
  const { error: saveError } = await supabase
    .from("brand_strategy_sections")
    .upsert({ strategy_id: strategyId, section_id: ARCHIVE_ID, status: "done", content: { comments: archived }, updated_at: new Date().toISOString() }, { onConflict: "strategy_id,section_id" });
  if (saveError) return { ok: false, error: saveError.message };
  const { error: clearError } = await supabase.from(COMMENT_TABLE).delete().eq("strategy_id", strategyId).in("id", ids);
  return clearError ? { ok: false, error: clearError.message } : { ok: true, ids, archived };
}
