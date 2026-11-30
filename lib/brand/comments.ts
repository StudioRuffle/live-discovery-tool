import type { createAdminClient } from "@/lib/supabase/admin";

// Comments on a shared strategy page (migration 0017).

export interface StrategyComment {
  id: string;
  target: string; // 'headline', a decision slot id, 'phase:<id>', 'never' or 'never:<title>'
  author: string;
  body: string;
  fromTeam: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

export const MAX_AUTHOR = 60;
export const MAX_BODY = 2000;
export const COMMENT_TABLE = "brand_strategy_comments";
export const COMMENT_COLUMNS = "id, target, author, body, from_team, resolved_at, created_at";

export function toComment(r: Record<string, unknown>): StrategyComment {
  return {
    id: r.id as string,
    target: r.target as string,
    author: r.author as string,
    body: r.body as string,
    fromTeam: Boolean(r.from_team),
    resolvedAt: (r.resolved_at as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

// null means comments can't be read (the migration hasn't been run, say), and
// the page then shows no commenting at all.
export async function loadComments(supabase: ReturnType<typeof createAdminClient>, strategyId: string): Promise<StrategyComment[] | null> {
  const { data, error } = await supabase.from(COMMENT_TABLE).select(COMMENT_COLUMNS).eq("strategy_id", strategyId).order("created_at");
  if (error) return null;
  return (data ?? []).map(toComment);
}

// Resolved comments that have been cleared off the page are kept here, in one
// row of brand_strategy_sections, so they can still be read by the team.
export const ARCHIVE_ID = "comment_archive";

export async function loadArchive(supabase: ReturnType<typeof createAdminClient>, strategyId: string): Promise<StrategyComment[]> {
  const { data, error } = await supabase.from("brand_strategy_sections").select("content").match({ strategy_id: strategyId, section_id: ARCHIVE_ID }).maybeSingle();
  // An unreadable archive must not be mistaken for an empty one, or the next save would replace it.
  if (error) throw new Error(error.message);
  return (data?.content as { comments?: StrategyComment[] } | null)?.comments ?? [];
}
