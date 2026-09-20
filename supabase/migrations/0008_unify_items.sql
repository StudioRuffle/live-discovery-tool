-- Unifies the pre-session questionnaire and the live Workshop into one
-- phase-organized list per session: every item (any of the 13 kinds - the
-- 7 question kinds plus the 6 exercise types) is now its own row in
-- `exercises`, and carries its own delivery mode instead of delivery being
-- implied by `type` (today `type='questionnaire'` means async, anything
-- else means live).
--
-- `delivery` defaults to 'live' since every existing non-questionnaire
-- exercise is a live one today. A separate one-off data-migration script
-- (not a SQL migration - the transformation is much easier to express in
-- JS than jsonb-wrangling SQL, and it's a one-time data move, not a
-- repeatable schema change) explodes every existing `questionnaire`
-- exercise's `config.questions[]` array into individual `type='question'`
-- rows with `delivery='async'`, migrates their responses to match, then
-- removes the old bundled `questionnaire` row. That script must run AFTER
-- this migration, and only after `'question'` exists on the enum - a new
-- enum value can't be used in the same transaction that adds it, which is
-- exactly why this is a separate step rather than one big migration.

alter table exercises add column delivery text not null default 'live';

alter type exercise_type add value 'question';
