-- Migration 0010 dropped and re-added responses.item_key, which silently
-- dropped the unique (exercise_id, attendee_id, item_key) constraint from
-- 0001 (Postgres removes constraints that reference a dropped column).
-- Since then, retried submits and "Back then re-answer" have been saving
-- duplicate rows. This restores the constraint and lets an attendee's
-- re-answer replace their earlier one instead of being ignored.

-- 1. Remove existing duplicates, keeping each attendee's most recent answer
--    per exercise item.
delete from responses r
using (
  select id,
         row_number() over (
           partition by exercise_id, attendee_id, item_key
           order by submitted_at desc, id desc
         ) as rn
  from responses
) d
where r.id = d.id
  and d.rn > 1;

-- 2. Restore the uniqueness rule.
alter table responses
  drop constraint if exists responses_exercise_id_attendee_id_item_key_key;
alter table responses
  add constraint responses_exercise_id_attendee_id_item_key_key
  unique (exercise_id, attendee_id, item_key);

-- 3. Allow anon to update responses, which an upsert (re-answer after Back)
--    needs. Unrestricted, matching the other anon policies on this table
--    (insert, select): attendee ids are unguessable UUIDs, not an
--    authenticated identity.
drop policy if exists "anon can update responses" on responses;
create policy "anon can update responses" on responses
  for update to anon using (true) with check (true);
