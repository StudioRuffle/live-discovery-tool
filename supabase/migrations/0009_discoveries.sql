-- Replaces per-item delivery (async/live chosen on every question/exercise,
-- see 0008_unify_items.sql) with per-discovery delivery: a session can now
-- hold multiple named "discoveries", each fixed to one delivery mode at
-- creation, each with its own phase-organized item list and its own
-- shareable link. Matches how sessions are actually run - some clients get
-- one fully-remote discovery, others get a mix of remote and in-person
-- discoveries for different groups of people.
--
-- `exercises.delivery` is left in place (not dropped) - nothing reads it
-- at the app layer anymore after this round, but there's no functional
-- need to risk a destructive column drop for a cosmetic cleanup. A
-- separate one-off data-migration script (scripts/migrate-to-discoveries.mjs)
-- backfills `discovery_id` on every existing exercise after this migration
-- is applied - it groups each session's existing items by their current
-- `delivery` value and creates one discovery per distinct value found.

create table discoveries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions (id) on delete cascade,
  name text not null,
  delivery text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index discoveries_session_id_idx on discoveries (session_id);

alter table discoveries enable row level security;

-- Same reasoning as "anon can read exercises"/"anon can read sessions" in
-- 0001_init_schema.sql - the public discovery-flow route needs to look up
-- a discovery's session_id/delivery/name without the service-role client.
create policy "anon can read discoveries" on discoveries
  for select to anon using (true);

alter table exercises add column discovery_id uuid references discoveries (id) on delete cascade;

create index exercises_discovery_id_idx on exercises (discovery_id);
