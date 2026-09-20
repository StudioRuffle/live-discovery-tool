-- Discovery redesign: the questionnaire and live Workshop are both grouped
-- into the same 4 fixed phases (North Star / Who You Are / What You
-- Believe / How You Show Up). The phases themselves are a hardcoded
-- constant (see lib/phases.ts PHASES), not stored anywhere - this column
-- only records which phase a *live* exercise belongs to, mirroring how
-- `position` already models an exercise's structural placement.
--
-- Plain nullable text rather than an enum: the 4 ids already live in the
-- app layer (PhaseId in lib/types.ts), validated there the same way
-- isPreSessionType/isPairExerciseType already validate exercise_type
-- groupings without their own enum. A text column means existing rows land
-- safely on phase = null ("Unassigned" in the facilitator UI) instead of
-- breaking, and a future phase id tweak never needs its own migration.
--
-- Never set on `questionnaire`-type exercises - the questionnaire's own
-- phase grouping lives per-question in config->questions[].phase (jsonb,
-- no migration needed there).

alter table exercises add column phase text;
