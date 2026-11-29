"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import type { Evidence } from "@/lib/brand/evidence";
import { DECISIONS } from "@/lib/brand/decisions";
import { COMMENT_COLUMNS, COMMENT_TABLE, MAX_AUTHOR, MAX_BODY, loadComments, toComment, type StrategyComment } from "@/lib/brand/comments";

// What a client can do from the private link, with no login: read the comments
// and add one. Resolving and deleting stay with the team.

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;
// A forwarded link shouldn't be able to fill the table without end.
const MAX_PER_STRATEGY = 500;

async function sharedStrategy(token: string) {
  if (typeof token !== "string" || !TOKEN.test(token)) return null;
  const supabase = createAdminClient();
  const { data } = await supabase.from("brand_strategies").select("id, evidence").eq("evidence->>shareToken", token).maybeSingle();
  if (!data) return null;
  const evidence = data.evidence as Evidence;
  if (evidence.shareToken !== token || !evidence.finalisedAt) return null;
  return { supabase, id: data.id as string };
}

const validTarget = (t: string) =>
  t === "headline" ||
  t === "note" ||
  t === "never" ||
  (t.startsWith("never:") && t.length <= 200) ||
  /^(phase|summary):[a-z_]{1,40}$/.test(t) ||
  DECISIONS.some((d) => d.id === t || [`${d.id}:rule`, `${d.id}:proof`, `${d.id}:quote`].includes(t));

export async function listSharedComments(token: string): Promise<StrategyComment[] | null> {
  const shared = await sharedStrategy(token);
  return shared ? loadComments(shared.supabase, shared.id) : null;
}

export async function addSharedComment(input: { token: string; target: string; author: string; body: string }): Promise<{ ok: boolean; comment?: StrategyComment; error?: string }> {
  const author = String(input.author ?? "").trim();
  const body = String(input.body ?? "").trim();
  const target = String(input.target ?? "");
  if (!author || author.length > MAX_AUTHOR) return { ok: false, error: "Add your name." };
  if (!body || body.length > MAX_BODY) return { ok: false, error: `Write a comment of up to ${MAX_BODY} characters.` };
  if (!validTarget(target)) return { ok: false, error: "That item can't take comments." };

  const shared = await sharedStrategy(input.token);
  if (!shared) return { ok: false, error: "This page is being updated. Please try again later." };
  const { count } = await shared.supabase.from(COMMENT_TABLE).select("id", { count: "exact", head: true }).eq("strategy_id", shared.id);
  if ((count ?? 0) >= MAX_PER_STRATEGY) return { ok: false, error: "This page has reached its comment limit. Please send us your notes directly." };

  const { data, error } = await shared.supabase
    .from(COMMENT_TABLE)
    .insert({ strategy_id: shared.id, target, author, body, from_team: false })
    .select(COMMENT_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Your comment didn't save. Please try again." };
  return { ok: true, comment: toComment(data) };
}
