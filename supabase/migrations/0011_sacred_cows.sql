-- "Sacred Cows" exercise type - facilitator lists the client's current
-- brand elements, attendees tag each Keep/Flexible/Kill. See
-- docs/responses-payload-shapes.md for the config/payload shape.
-- responses.item_key already coalesces a generic `itemId` key
-- (0010_new_exercise_types.sql), so no further schema change is needed
-- for this type's per-item submissions.
alter type exercise_type add value if not exists 'sacred_cows';
