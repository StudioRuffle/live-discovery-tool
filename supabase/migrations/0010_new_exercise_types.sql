-- 9 new exercise types for the 25-item standard discovery template - see
-- docs/responses-payload-shapes.md for each type's config/payload shape.
-- Postgres requires one statement per enum value and forbids using a value
-- added earlier in the same transaction, matching the 0003/0004/0008
-- precedent - run this file as-is (each ALTER TYPE auto-commits).
alter type exercise_type add value if not exists 'point_allocation';
alter type exercise_type add value if not exists 'attendee_references';
alter type exercise_type add value if not exists 'dos_and_donts';
alter type exercise_type add value if not exists 'moodboard_sort';
alter type exercise_type add value if not exists 'colour_reaction';
alter type exercise_type add value if not exists 'word_to_image_bridge';
alter type exercise_type add value if not exists 'typography_pairing';
alter type exercise_type add value if not exists 'journey_stage_reaction';
alter type exercise_type add value if not exists 'competitive_rating_matrix';

-- Broaden responses.item_key to also recognize a generic `itemId` payload
-- key, alongside the existing `pairId`/`imageId` - journey_stage_reaction
-- reacts to text-only stages, not images, so it uses `itemId` rather than
-- overloading `imageId` onto a non-image item. A generated column's
-- expression can't be altered in place, so this drops and re-adds it;
-- Postgres recomputes it for every existing row from the same underlying
-- `payload` data, so no data is lost.
alter table responses drop column item_key;
alter table responses add column item_key text generated always as (
  coalesce(payload ->> 'pairId', payload ->> 'imageId', payload ->> 'itemId', '')
) stored;

-- New bucket for attendee-uploaded reference images (Attendee-Sourced
-- References) - same public/size/mime shape as the existing
-- visual-reaction bucket (0002_visual_reaction_storage.sql), kept
-- separate since this is the one bucket attendees (not just facilitators)
-- write into.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attendee-references', 'attendee-references', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Anon can upload into this bucket only - scoped to bucket_id so this
-- can't be used to write into visual-reaction or any other bucket. There
-- is deliberately no anon update/delete policy: an attendee can add
-- reference images but not remove or overwrite someone else's.
create policy "anon can upload attendee references"
on storage.objects for insert to anon
with check (bucket_id = 'attendee-references');
