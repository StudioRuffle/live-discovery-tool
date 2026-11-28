-- Brand strategy projects. A project gathers the sources a draft brand
-- strategy is generated from: any number of sessions (e.g. an EDGE
-- Pre-Discovery session and a separate EDGE Live Discovery session) plus
-- uploaded documents (call transcripts, a brand audit PDF).
--
-- Everything here is facilitator-only: RLS is on and there are no anon
-- policies, so only the service-role client (server actions behind the
-- facilitator PIN) can read or write. Responses stay where they are - a
-- project only points at sessions, it never copies answers.

create table brand_projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create index brand_projects_client_id_idx on brand_projects (client_id);

-- Which sessions feed a project. Picked explicitly, so scratch/test
-- sessions never leak into a strategy.
create table brand_project_sessions (
  project_id uuid not null references brand_projects (id) on delete cascade,
  session_id uuid not null references sessions (id) on delete cascade,
  primary key (project_id, session_id)
);

create index brand_project_sessions_session_id_idx on brand_project_sessions (session_id);

-- Uploaded sources. The original file lives in the private
-- `brand-documents` bucket (kept so a PDF audit can later be handed to
-- Claude natively, colours and screenshots included); `extracted_text` is
-- the plain text pulled out at upload so it can be previewed and searched.
create table brand_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brand_projects (id) on delete cascade,
  kind text not null check (kind in ('transcript', 'audit', 'other')),
  label text not null,
  file_name text not null,
  mime_type text,
  storage_path text not null,
  size_bytes bigint,
  extracted_text text,
  word_count integer,
  created_at timestamptz not null default now()
);

create index brand_documents_project_id_idx on brand_documents (project_id);

alter table brand_projects enable row level security;
alter table brand_project_sessions enable row level security;
alter table brand_documents enable row level security;

-- Private bucket: no public read, no anon policies. The service-role key
-- bypasses storage RLS, and the browser only ever uploads through a signed
-- upload URL minted by a facilitator-gated server action.
insert into storage.buckets (id, name, public, file_size_limit)
values ('brand-documents', 'brand-documents', false, 52428800)
on conflict (id) do nothing;
