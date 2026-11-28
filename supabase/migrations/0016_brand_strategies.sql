-- Generated brand strategy drafts. One row per generation run (a "draft"),
-- with one row per section so sections can be written, edited and
-- regenerated independently without overwriting each other.
--
-- Facilitator-only, like 0015: RLS on, no anon policies.

-- Free-text facts about the client that no discovery answer carries
-- (audience size, years running, proof points). Included with every
-- section the writer produces.
alter table brand_projects add column if not exists context text;

create table brand_strategies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brand_projects (id) on delete cascade,
  name text not null,
  -- The assembled evidence at the moment of generation, so every section
  -- of a draft is written from the same snapshot and a draft can be
  -- regenerated later without the answers having shifted underneath it.
  evidence jsonb not null,
  created_at timestamptz not null default now()
);

create index brand_strategies_project_id_idx on brand_strategies (project_id);

create table brand_strategy_sections (
  strategy_id uuid not null references brand_strategies (id) on delete cascade,
  section_id text not null,
  status text not null default 'pending' check (status in ('pending', 'generating', 'done', 'error')),
  content jsonb,
  edited boolean not null default false,
  error text,
  updated_at timestamptz not null default now(),
  primary key (strategy_id, section_id)
);

alter table brand_strategies enable row level security;
alter table brand_strategy_sections enable row level security;
