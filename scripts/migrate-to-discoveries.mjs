// One-off data migration for 0009_discoveries.sql - NOT a repeatable
// schema migration, run this by hand exactly once after 0009 has been
// applied (it needs the `discoveries` table and `exercises.discovery_id`
// column to already exist).
//
// Replaces per-item delivery with per-discovery delivery: for each
// session, groups its existing non-legacy exercises by their current
// `delivery` value and creates one named discovery per distinct value
// found ("Discovery 1" for async, "Discovery 2" for live, if both are
// present - async always numbered first for consistency), then backfills
// `discovery_id` on those exercises to point at the new row.
//
// Safely re-runnable: skips any exercise that already has a discovery_id
// set, so a partial or repeated run never creates duplicate discoveries
// for a session that's already been migrated.
//
// Usage:
//   node --env-file=.env.local scripts/migrate-to-discoveries.mjs
//   node --env-file=.env.local scripts/migrate-to-discoveries.mjs --dry-run

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the environment.");
  process.exit(1);
}

const dryRun = process.argv.includes("--dry-run");
const supabase = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  const { data: sessions, error: sessionsError } = await supabase.from("sessions").select("id, name");
  if (sessionsError) throw sessionsError;

  let totalDiscoveriesCreated = 0;
  let totalExercisesBackfilled = 0;
  let totalExercisesSkipped = 0;

  for (const session of sessions ?? []) {
    const { data: exercises, error: exercisesError } = await supabase
      .from("exercises")
      .select("id, type, delivery, discovery_id")
      .eq("session_id", session.id);
    if (exercisesError) throw exercisesError;

    // Legacy `questionnaire` rows (pre-0008_unify_items.sql, already
    // superseded and ignored by the app) never get a discovery - they're
    // left exactly as they are.
    const candidates = (exercises ?? []).filter((e) => e.type !== "questionnaire" && !e.discovery_id);
    const alreadyMigrated = (exercises ?? []).filter((e) => e.type !== "questionnaire" && e.discovery_id).length;
    totalExercisesSkipped += alreadyMigrated;
    if (candidates.length === 0) {
      if (alreadyMigrated > 0) {
        console.log(`Session ${session.id} (${session.name}): already migrated, skipping.`);
      }
      continue;
    }

    console.log(`\nSession ${session.id} (${session.name}): ${candidates.length} exercise(s) to migrate.`);

    const deliveries = [...new Set(candidates.map((e) => e.delivery))].sort((a, b) =>
      a === b ? 0 : a === "async" ? -1 : 1
    );

    let discoveryNumber = 1;
    for (const delivery of deliveries) {
      const name = `Discovery ${discoveryNumber}`;
      const exerciseIds = candidates.filter((e) => e.delivery === delivery).map((e) => e.id);

      console.log(
        `  ${dryRun ? "Would create" : "Creating"} "${name}" (${delivery}) with ${exerciseIds.length} item(s).`
      );

      if (!dryRun) {
        const { data: discovery, error: insertError } = await supabase
          .from("discoveries")
          .insert({ session_id: session.id, name, delivery, position: discoveryNumber - 1 })
          .select("id")
          .single();
        if (insertError || !discovery) throw new Error(insertError?.message ?? "Failed to create discovery");

        const { error: updateError } = await supabase
          .from("exercises")
          .update({ discovery_id: discovery.id })
          .in("id", exerciseIds);
        if (updateError) throw updateError;
      }

      totalDiscoveriesCreated += 1;
      totalExercisesBackfilled += exerciseIds.length;
      discoveryNumber += 1;
    }
  }

  console.log(
    `\nDone.${dryRun ? " (dry run)" : ""} ${totalDiscoveriesCreated} discovery(ies) and ${totalExercisesBackfilled} backfilled exercise(s)` +
      (totalExercisesSkipped > 0 ? `, ${totalExercisesSkipped} already migrated and skipped.` : ".")
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
