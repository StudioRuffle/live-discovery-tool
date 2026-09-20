// One-off data migration for 0008_unify_items.sql - NOT a repeatable
// schema migration, run this by hand exactly once after 0008 has been
// applied (it needs the `question` value on the exercise_type enum to
// already exist).
//
// Explodes every legacy `type: 'questionnaire'` exercise's
// `config.questions[]` array into individual `type: 'question'` exercise
// rows - reusing each question's own `id` as the new row's id where
// possible, so its original response payloads
// (`payload.answers[].questionId`) can be migrated into new
// one-row-per-attendee-per-question response rows by id correspondence.
// Some real legacy questions (found in the EDGE session) have short
// hand-authored ids like "a9" rather than a UUID, which the `exercises.id
// uuid` column can't store - those get a freshly generated UUID instead,
// tracked in a per-exercise old-id -> new-id map used when migrating that
// exercise's responses, so the id correspondence still holds even when the
// id itself had to change. New rows get `delivery: 'async'` (matching how
// these questions behaved before unification) and `phase` lifted out of
// the question's own `phase` field into the new row's top-level column.
//
// Deliberately non-destructive: this script only INSERTS new `question`
// exercises and new `responses` rows. It never touches or deletes the
// original `questionnaire` exercise rows or their original response rows.
// The app already ignores `type: 'questionnaire'` rows entirely (see
// page.tsx's `allItems` filter), so the old rows become inert leftovers
// once this has run - verify the new rows render correctly in the
// builder/Answers view, THEN delete the old rows in a separate, deliberate
// follow-up (not part of this script).
//
// Usage:
//   node --env-file=.env.local scripts/migrate-unify-items.mjs
//   node --env-file=.env.local scripts/migrate-unify-items.mjs --dry-run

import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the environment.");
  process.exit(1);
}

const dryRun = process.argv.includes("--dry-run");
const supabase = createClient(url, key, { auth: { persistSession: false } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Deterministic per (legacy exercise, old question id) so a non-UUID
// legacy id (e.g. "a9") always maps to the same new UUID across repeated
// runs - that's what makes the "already migrated?" re-run check below
// still work for these ids, since a fresh crypto.randomUUID() each run
// would create duplicate rows instead.
function deterministicUuid(seed) {
  const hash = createHash("sha256").update(seed).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function main() {
  const { data: legacyExercises, error } = await supabase
    .from("exercises")
    .select("id, session_id, config")
    .eq("type", "questionnaire");
  if (error) throw error;

  if (!legacyExercises || legacyExercises.length === 0) {
    console.log("No legacy `questionnaire` exercises found - nothing to migrate.");
    return;
  }

  console.log(`Found ${legacyExercises.length} legacy \`questionnaire\` exercise(s).${dryRun ? " (dry run - no writes will happen)" : ""}`);

  let totalQuestionsCreated = 0;
  let totalResponsesCreated = 0;
  let totalQuestionsSkipped = 0;

  for (const legacy of legacyExercises) {
    const questions = legacy.config?.questions ?? [];
    console.log(`\nSession ${legacy.session_id} - exercise ${legacy.id}: ${questions.length} question(s) in config.`);
    if (questions.length === 0) continue;

    // Positions are a flat sequence across every exercise in the session
    // (see nextExercisePosition in app/facilitator/actions.ts) - find the
    // current max so the new rows land after everything that already
    // exists, then assign strictly increasing positions in original
    // config.questions[] order to preserve their relative sequence.
    const { data: posRows, error: posErr } = await supabase
      .from("exercises")
      .select("position")
      .eq("session_id", legacy.session_id)
      .order("position", { ascending: false })
      .limit(1);
    if (posErr) throw posErr;
    let nextPosition = (posRows?.[0]?.position ?? -1) + 1;

    // A valid-UUID old id is reused as-is; otherwise a deterministic UUID
    // is derived from (this exercise's id, the old id) so the mapping is
    // stable across re-runs. oldToNewId is used below to translate each
    // response's `questionId` even when the id itself had to change.
    const oldToNewId = new Map(
      questions.map((q) => [q.id, UUID_RE.test(q.id) ? q.id : deterministicUuid(`${legacy.id}:${q.id}`)])
    );

    // Guard against a row that's already been migrated - lets the script
    // be safely re-run without duplicating work.
    const newIds = [...oldToNewId.values()];
    const { data: existing, error: existingErr } = await supabase
      .from("exercises")
      .select("id")
      .in("id", newIds);
    if (existingErr) throw existingErr;
    const alreadyMigrated = new Set((existing ?? []).map((e) => e.id));

    const toCreate = questions.filter((q) => !alreadyMigrated.has(oldToNewId.get(q.id)));
    totalQuestionsSkipped += questions.length - toCreate.length;
    if (questions.length !== toCreate.length) {
      console.log(`  ${questions.length - toCreate.length} question(s) already migrated - skipping those.`);
    }
    if (toCreate.length === 0) continue;

    const newRows = toCreate.map((q) => {
      // `section` is legacy metadata fully superseded by the new `phase`
      // column - dropped rather than carried into QuestionItemConfig,
      // which has no such field.
      const { id: oldId, phase, section: _section, ...config } = q;
      return {
        id: oldToNewId.get(oldId),
        session_id: legacy.session_id,
        type: "question",
        phase: phase ?? null,
        position: nextPosition++,
        delivery: "async",
        config,
      };
    });

    console.log(`  ${dryRun ? "Would insert" : "Inserting"} ${newRows.length} new \`question\` row(s):`);
    for (const row of newRows) {
      console.log(`    - ${row.id}  [${row.config.kind ?? "text"}]  phase=${row.phase ?? "none"}  "${row.config.text.slice(0, 60)}"`);
    }

    if (!dryRun) {
      const { error: insertErr } = await supabase.from("exercises").insert(newRows);
      if (insertErr) throw insertErr;
    }
    totalQuestionsCreated += newRows.length;

    // Migrate responses: one legacy row per respondent holding
    // `{ answers: [{questionId, ...answer}] }` becomes one new row per
    // (attendee, question) pair, keyed by the reused question id.
    const { data: legacyResponses, error: respErr } = await supabase
      .from("responses")
      .select("attendee_id, payload, submitted_at")
      .eq("exercise_id", legacy.id);
    if (respErr) throw respErr;

    console.log(`  ${legacyResponses?.length ?? 0} legacy response row(s) (one per respondent) found.`);

    const allNewIds = [...oldToNewId.values()];
    let candidateResponses = [];
    for (const r of legacyResponses ?? []) {
      const answers = r.payload?.answers ?? [];
      for (const a of answers) {
        const { questionId, ...payload } = a;
        const newId = oldToNewId.get(questionId);
        if (!newId) continue; // stray id not present in this exercise's config - skip
        candidateResponses.push({
          exercise_id: newId,
          attendee_id: r.attendee_id,
          payload,
          submitted_at: r.submitted_at,
        });
      }
    }

    // Guard against duplicating responses on a re-run: drop any
    // (exercise_id, attendee_id) pair that already has a row.
    const { data: existingResponses, error: existingRespErr } = await supabase
      .from("responses")
      .select("exercise_id, attendee_id")
      .in("exercise_id", allNewIds);
    if (existingRespErr) throw existingRespErr;
    const existingPairs = new Set((existingResponses ?? []).map((r) => `${r.exercise_id}:${r.attendee_id}`));
    const newResponses = candidateResponses.filter((r) => !existingPairs.has(`${r.exercise_id}:${r.attendee_id}`));

    if (newResponses.length !== candidateResponses.length) {
      console.log(`  ${candidateResponses.length - newResponses.length} response(s) already migrated - skipping those.`);
    }
    console.log(`  ${dryRun ? "Would insert" : "Inserting"} ${newResponses.length} new per-question response row(s).`);
    if (!dryRun && newResponses.length > 0) {
      const { error: insertRespErr } = await supabase.from("responses").insert(newResponses);
      if (insertRespErr) throw insertRespErr;
    }
    totalResponsesCreated += newResponses.length;
  }

  console.log(
    `\nDone.${dryRun ? " (dry run)" : ""} ${totalQuestionsCreated} question row(s) and ${totalResponsesCreated} response row(s) ${dryRun ? "would be" : "were"} created` +
      (totalQuestionsSkipped > 0 ? `, ${totalQuestionsSkipped} question(s) already migrated and skipped.` : ".")
  );
  if (!dryRun) {
    console.log(
      "Old `questionnaire` exercise rows and their original response rows were left untouched. " +
        "Verify the new rows render correctly in the facilitator builder and Answers view, then " +
        "delete the old rows in a separate follow-up once confirmed."
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
