-- Lets the attendee-facing client read back its own submitted responses,
-- so it can reconcile its local progress cache against what the server
-- actually has. Without this, a facilitator's "Reset responses" (which
-- only clears the DB) has no way to un-stick an attendee's browser -
-- localStorage still says they're done/mid-way, and the client had no way
-- to check otherwise since only an insert policy existed before this.
--
-- Unrestricted (`using (true)`), matching the existing posture of every
-- other anon policy in this schema (e.g. "anon can read sessions", "anon
-- can submit responses") - attendee ids are unguessable random UUIDs, not
-- an authenticated identity, so there's no stronger scoping to apply here;
-- response payloads are discovery-session answers, not sensitive PII.
create policy "anon can read responses" on responses
  for select to anon using (true);
