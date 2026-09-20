-- The redesigned questionnaire header shows "{client name} · Discovery"
-- next to the question counter. The public /questionnaire/[sessionId] page
-- deliberately uses the anon-key client (see lib/supabase/public.ts, kept
-- cookie-free so the route stays cacheable) - but `clients` has no anon
-- select policy at all (0001_init_schema.sql), by design, so a plain
-- `sessions.select("*, clients(name)")` from that client silently comes
-- back with clients: null under RLS.
--
-- Rather than opening up the whole `clients` table to anon (which would
-- leak every client's name to anyone holding any one session link) or
-- routing this through the service-role client (reserved for
-- facilitator-PIN-gated code, which this public route isn't), this adds a
-- narrow security-definer RPC: given a session id someone already has the
-- link for, return just that session's client name and nothing else.
create or replace function get_session_client_name(p_session_id uuid)
returns text
language sql
security definer
set search_path = public
as $$
  select clients.name
  from sessions
  join clients on clients.id = sessions.client_id
  where sessions.id = p_session_id;
$$;

revoke execute on function get_session_client_name(uuid) from public;
grant execute on function get_session_client_name(uuid) to anon;
