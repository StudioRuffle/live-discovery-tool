-- Widens the visual-reaction bucket to also accept short video clips (for
-- "Benchmark" style live exercises - reacting to a reference brand's motion
-- work, not just stills) - scoped to this bucket only, since the other 4
-- gallery-based exercise types (moodboard_sort, dos_and_donts,
-- word_to_image_bridge, typography_pairing) share visual_reaction's config
-- shape but stay stills-only for now.
--
-- Applied live via the Storage Admin API (service-role key), same as
-- 0002_visual_reaction_storage.sql's original bucket creation - this file
-- exists so the bucket is reproducible from a fresh project.
--
-- 50MB cap (vs images' 15MB pre-resize guard) since video isn't
-- client-side resized before upload - resizeImageForUpload only knows how
-- to re-encode still images via a canvas.

update storage.buckets
set
  file_size_limit = 52428800, -- 50MB
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
where id = 'visual-reaction';
