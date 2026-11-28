import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildProfile, type Profile } from "@/lib/personality";
import type { PairExerciseConfig, PriorityRankingConfig, QuestionItemConfig } from "@/lib/types";

// Reads the profile a "personality" question is built on: the word pairs and the feelings ranking in
// the pre-discovery it points at, and the answers people gave to them.
export async function loadProfile(exerciseId: string): Promise<{ profile: Profile; config: QuestionItemConfig } | null> {
  const supabase = createAdminClient();
  const { data: ex } = await supabase.from("exercises").select("config").eq("id", exerciseId).single();
  const config = (ex?.config ?? {}) as QuestionItemConfig;
  if (!ex || config.kind !== "personality") return null;

  const read = async (id: string | undefined) => {
    if (!id) return { config: null, rows: [] as { payload: unknown }[] };
    const { data: e } = await supabase.from("exercises").select("config").eq("id", id).single();
    const { data: rows } = await supabase.from("responses").select("payload").eq("exercise_id", id);
    return { config: (e?.config ?? null) as Record<string, unknown> | null, rows: rows ?? [] };
  };
  const [pairs, feelings] = await Promise.all([read(config.pairExerciseId), read(config.feelingsExerciseId)]);
  const profile = buildProfile(
    (pairs.config as unknown as PairExerciseConfig | null)?.pairs ?? [],
    pairs.rows,
    (feelings.config as unknown as PriorityRankingConfig | null)?.items ?? [],
    feelings.rows
  );
  if (config.summary?.trim()) profile.summary = config.summary.trim();
  return { profile, config };
}
