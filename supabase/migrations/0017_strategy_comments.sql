-- Comments a client leaves on their shared strategy page, and the team's
-- replies. Written and read only by server code (the share link is checked
-- there), so like 0015 and 0016: RLS on, no anon policies.

create table brand_strategy_comments (
  id uuid primary key default gen_random_uuid(),
  strategy_id uuid not null references brand_strategies (id) on delete cascade,
  -- Which item on the page: 'headline', a decision slot id, 'phase:<id>',
  -- 'never' or 'never:<title>'.
  target text not null check (char_length(target) <= 200),
  author text not null check (char_length(author) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  from_team boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index brand_strategy_comments_strategy_id_idx on brand_strategy_comments (strategy_id);

alter table brand_strategy_comments enable row level security;
