# `exercises.config` and `responses.payload` shapes

`config` is facilitator-authored exercise setup (written by the service-role
client). `payload` is what an attendee submits (written by the anon client,
insert-only, never readable back by anon). Both are untyped `jsonb` at the
database level — this is the source of truth for their shapes per exercise
`type`.

Every `payload` that represents a choice among multiple items (a pair, an
image) must include that item's id under the key `pairId` or `imageId` —
`responses.item_key` is a generated column derived from those keys and is
what the unique constraint `(exercise_id, attendee_id, item_key)` is built
on. Get the key name wrong and duplicate-submission protection silently
stops working for that exercise type.

Every exercise (any of the 13 kinds, including `question`) has an
`exercises.phase` column (plain nullable `text`, added in
`0005_exercise_phase.sql`) tagging it into one of the 4 fixed discovery
phases — see `PhaseId`/`PHASES` in `lib/types.ts`/`lib/phases.ts`. It's a
real column, not part of `config`, since it's structural placement like
`position` rather than exercise setup. The legacy `questionnaire` type
(see below) is the one exception — it leaves `phase` `null` and instead
tags phase per-question via `config.questions[].phase`.

Every exercise belongs to one `discoveries` row via `exercises.discovery_id`
(added in `0009_discoveries.sql`). A discovery is a named, self-contained
item list within a session, fixed to one delivery mode (`'async'` or
`'live'`) at creation — this is what the single attendee-facing route,
`/discovery/[discoveryId]`, uses to decide its copy and whether it gates on
`session.status`. A session can hold several discoveries (e.g. one sent
out remotely to one group, another run live in the room with a different
one) instead of a single fixed async bucket and a single fixed live
bucket. `exercises.delivery` still exists as a column (not-null, default
`'live'`, added in `0008_unify_items.sql` back when delivery was a
per-item concept) and is still populated — denormalized from the parent
discovery at creation time — but nothing at the app layer reads it
anymore; the discovery it belongs to is the source of truth.

## `values_tension` / `word_choice`

Same shape for both — only the copy differs (value-pair vs. single
descriptive word).

**config**
```json
{
  "pairs": [
    { "id": "p1", "left": "Speed", "right": "Craft" }
  ]
}
```

**payload** (one row per attendee per pair)
```json
{ "pairId": "p1", "choice": "left", "note": "optional short text" }
```
`choice` is `"left"` or `"right"`. `note` is optional.

## `keep_cut`

**config**: `{}` — no facilitator setup needed.

**payload** (one row per attendee for the whole exercise — no `pairId`, so
`item_key` is `''`, which is what makes the unique constraint enforce
"one submission per attendee" here instead of "one per item")
```json
{ "keep": "the thing they couldn't lose", "cut": "the thing that needs to go" }
```

Content-hiding pre-reveal is enforced by the server action layer (a
service-role query that selects `id`/`attendee_id` but never `payload` while
`exercises.reveal_state = 'hidden'`), not by RLS — anon can never read
`payload` regardless of reveal state anyway.

## `visual_reaction`

**config**
```json
{
  "images": [
    { "id": "img1", "url": "https://.../image.jpg", "path": "exerciseId/uuid.jpg", "order": 0 }
  ]
}
```
`url` is a public Supabase Storage URL (bucket `visual-reaction`). `path`
is the bucket-relative storage path, kept alongside `url` so removing an
image can delete the actual blob without reverse-parsing it out of the URL.

**payload** (one row per attendee per image)
```json
{ "imageId": "img1", "reaction": "up", "note": "optional short text" }
```
`reaction` is `"up"` or `"down"`.

## `perceptual_map`

**config**
```json
{
  "xAxis": { "left": "Legacy", "right": "Emerging" },
  "yAxis": { "bottom": "Regional", "top": "National" },
  "competitors": [{ "id": "c1", "name": "Competitor A" }]
}
```

**payload** (one row per attendee for the whole exercise — all competitor
placements submitted together, so again no `pairId`/`imageId` and `item_key`
is `''`)
```json
{
  "placements": [
    { "competitorId": "c1", "x": 0.42, "y": 0.87 }
  ]
}
```
`x`/`y` are normalized `0..1` within the axis bounds, not pixel coordinates.

## `priority_ranking`

**config**
```json
{
  "items": [{ "id": "i1", "label": "Speed to market" }]
}
```

**payload** (one row per attendee for the whole exercise - the attendee's
full ranking submitted together, so again no `pairId`/`imageId` and
`item_key` is `''`)
```json
{ "order": ["i1", "i3", "i2"] }
```
`order` is every item id, most important first. Results are scored as a
Borda count: within one respondent's ranking of `n` items, the item at
index `i` earns `n - i` points, summed across respondents (see
`/api/facilitator/priority-ranking-results/[exerciseId]`).

## `point_allocation`

**config**
```json
{ "items": [{ "id": "i1", "label": "Grow attendance" }], "totalPoints": 100 }
```

**payload** (one row per attendee for the whole exercise — item_key `''`)
```json
{ "allocations": [{ "itemId": "i1", "points": 40 }] }
```
Results sum points per item across respondents (see
`/api/facilitator/point-allocation-results/[exerciseId]`).

## `attendee_references`

**config**: `{ "maxReferences": 3 }` — the only facilitator setup; everything
else is supplied by the attendee.

**payload** (one row per attendee for the whole exercise — item_key `''`).
The one exercise type where attendees write to Storage, not just
`responses` — uploads go straight from the browser to the new
`attendee-references` bucket (public, anon-insert-only policy,
`0010_new_exercise_types.sql`), same `url`/`path` split as `ImageItem`.
```json
{
  "references": [
    { "url": "https://.../image.jpg", "path": "exerciseId/attendeeId/uuid.jpg", "why": "Confident use of type" },
    { "link": "https://example.com/some-event", "why": "Feels like the room we want" }
  ]
}
```
Each reference is an uploaded image (`url` + `path`), a pasted http(s) `link`,
or both; only image references have a Storage `path` to clean up.
Deleting this exercise (or its discovery) sweeps the `attendee-references`
bucket for paths found in `responses.payload`, not `exercises.config` —
the one cleanup path that reads from responses instead of config.

## `moodboard_sort` / `dos_and_donts`

Same shape for both (`isGallerySortType`) — only the default bucket
labels differ (Yes/No/Maybe vs. Never-us/Core-to-us, both
facilitator-editable). Images live in the `visual-reaction` bucket, same
as `visual_reaction`.

**config**
```json
{
  "images": [{ "id": "img1", "url": "https://.../image.jpg", "path": "exerciseId/uuid.jpg", "order": 0 }],
  "buckets": [{ "id": "b1", "label": "Yes" }, { "id": "b2", "label": "No" }, { "id": "b3", "label": "Maybe" }]
}
```

**payload** (one row per attendee per image — item_key from `imageId`)
```json
{ "imageId": "img1", "bucketId": "b1" }
```

## `colour_reaction`

**config**
```json
{ "swatches": [{ "id": "s1", "hex": "#FF2252", "label": "Brand coral" }] }
```

**payload** (one row per attendee for the whole exercise — item_key `''`)
```json
{ "right": ["s1"], "wrong": ["s2"] }
```
Swatch ids that felt right vs. wrong for the brand.

## `word_to_image_bridge` / `typography_pairing`

Same shape for both (`isGalleryChoiceType`) — `prompt` is the bridge word
for `word_to_image_bridge`; `typography_pairing` leaves it unset. Images
live in the `visual-reaction` bucket.

**config**
```json
{
  "images": [{ "id": "img1", "url": "https://.../image.jpg", "path": "exerciseId/uuid.jpg", "order": 0 }],
  "prompt": "Bold"
}
```

**payload** (one row per attendee for the whole exercise — item_key `''` —
a single favourite pick, not a per-image reaction)
```json
{ "imageId": "img1", "note": "optional short text" }
```

## `journey_stage_reaction`

Same up/down+note mechanic as `visual_reaction`, over text-only stage
cards instead of images.

**config**
```json
{ "stages": [{ "id": "st1", "label": "Pre-event comms" }] }
```

**payload** (one row per attendee per stage). Uses the generic `itemId`
key, not `imageId` — a stage isn't an image — which is why
`responses.item_key`'s generated column was broadened in
`0010_new_exercise_types.sql` to also coalesce `itemId`.
```json
{ "itemId": "st1", "reaction": "up", "note": "optional short text" }
```

## `competitive_rating_matrix`

**config**
```json
{
  "competitors": [{ "id": "c1", "name": "Us" }, { "id": "c2", "name": "Competitor A" }],
  "traits": [{ "id": "t1", "label": "Innovation" }]
}
```

**payload** (one row per attendee for the whole exercise — item_key `''`)
```json
{ "ratings": [{ "competitorId": "c1", "traitId": "t1", "value": 4 }] }
```
Live-call-only tool (see `LIVE_DISCOVERY_TEMPLATE` in
`lib/discovery-templates.ts`) — not part of the 25-item async template.

## `sacred_cows`

Added in `0011_sacred_cows.sql`. Facilitator lists the client's *current*
brand elements (existing logo, tagline, colour, mascot...); attendees tag
each one Keep, Flexible, or Kill - tells the design team what's actually
off-limits versus fair game before they start, rather than finding out
partway through a round of concepts.

**config**
```json
{ "items": [{ "id": "i1", "label": "Current logo" }] }
```

**payload** (one row per attendee per item - item_key from the generic
`itemId` key, same as `journey_stage_reaction`, since these are text
items, not images)
```json
{ "itemId": "i1", "verdict": "keep" }
```
`verdict` is `"keep"`, `"flexible"`, or `"kill"`.

## `question`

One of 7 question kinds (`text`, `choice`, `scale`, `scales`, `ranking`,
`fill`, `wordbank`), each its own top-level exercise row — see
`QuestionItemConfig`/`QuestionItemResponsePayload` in `lib/types.ts` and
`lib/question-logic.ts` for the per-kind completeness/serialization
switches. Post-unification (`0008_unify_items.sql`) this replaced the old
bundled `questionnaire` type's `config.questions[]` array: what used to be
one array entry is now one exercise row, with its own `id`/`phase`/
`delivery` like any other exercise, so a question can be sent async
(the old questionnaire behavior) or live (asked mid-workshop) — either
way it renders through the same `QuestionBody` component and writes
through the same `responses` table as every other exercise type.

**config** (fields used depend on `kind`; only `text`+`kind` are always present)
```json
{ "kind": "choice", "text": "Which best describes the ambition here?", "help": "optional helper text", "options": ["Category leader", "Fast follower"], "allowNote": true }
```
Other kinds' extra fields: `scale` → `scaleMin`/`scaleMax`/`minLabel`/
`maxLabel`; `scales` → `rows: [{id, label}]`; `ranking` → `items: [{id,
label}]`; `fill` → `template`/`count`/`blankWidth`; `wordbank` →
`wordOptions`/`wordGroups`/`allowCustom`.

**payload** (one row per attendee per question — `item_key` is `''`, same
"one submission per attendee" pattern as `keep_cut`/`perceptual_map`/
`priority_ranking`, since a question is never a multi-item choice)
```json
{ "kind": "choice", "text": "Category leader", "note": "optional short text" }
```
Every kind's payload always carries a `text` field — a human-readable
summary of the answer regardless of kind (e.g. the selected option's
label for `choice`, a rendered "3 / 5" for `scale`) — which is what every
results view actually displays, so a facilitator-facing panel never needs
to branch on `kind` to render an answer.

Results are shown by respondent name (via `attendees.name`, joined in
`/api/facilitator/question-results/[exerciseId]`) rather than kept
anonymous, same as the legacy `questionnaire` type below — knowing who
said what is the point of a question, unlike the anonymous-by-design
exercise types.

## `question` kind `wall` (Write & Vote) and kind `predict` (Predict the room)

Two live-room exercises that sit inside the `question` family, so they need
no database change. Both use `responses.item_key` (generated from `itemId`)
to hold several rows per attendee.

**wall config**: `{ "kind": "wall", "text": "...", "maxIdeas": 3, "votesEach": 3, "stage": "write" }`.
`stage` is `write` -> `vote` -> `results`, moved by the facilitator
(`setWallStage`); attendee phones poll `exercises.config` and follow it.

**wall payloads** (anon can read `responses`, which is how phones show each
other's ideas without names):
```json
{ "kind": "idea", "itemId": "idea-1", "text": "..." }
{ "kind": "vote", "itemId": "vote:<authorId>:<ideaItemId>", "ideaKey": "<authorId>:<ideaItemId>" }
{ "kind": "wall", "text": "(finished)" }
```
The last row has no `itemId` (so `item_key` is `''`); it is the marker the
attendee flow uses to know the exercise is finished. Anything reading wall
answers must ignore rows whose `kind` is not `idea` or `vote`.

**predict config**: `{ "kind": "predict", "text": "...", "targetExerciseId": "<exercise id>" }`.
**predict payload** (one row, `item_key ''`): `{ "kind": "predict", "text": "(predicted)", "picks": { "<pairId>": "left" } }`
for pair exercises, or `{ ..., "pick": "<item id>" }` for the top item of a
ranking or point split. Predictions are never sent to the strategy evidence.

## `questionnaire` (legacy)

Superseded by individual `question` rows (see above) as of
`0008_unify_items.sql`. No longer created by the builder — this section
only documents rows from before the unification that haven't yet been
migrated. Still handled by
`/facilitator/sessions/[sessionId]/exercises/[exerciseId]/page.tsx` and
`/api/facilitator/questionnaire-results/[exerciseId]` so old data stays
viewable, but the unified builder, the two attendee routes, and the
Answers decks all only understand the 13 kinds above (including
`question`) — a leftover `questionnaire` row will not appear in any of
those until it's been exploded into `question` rows by the one-off data
migration.

**config**
```json
{
  "questions": [{ "id": "q1", "text": "What does success look like for this project?", "phase": "north_star" }]
}
```
`phase` (optional, one of the 4 `PhaseId`s) groups questions under a
phase-intro interstitial on the fill-out page — see `buildPhaseSteps()` in
`lib/phases.ts`. Questions with no `phase` get no intro screen.

**payload** (one row per respondent for the whole exercise - all answers
submitted together, so again no `pairId`/`imageId` and `item_key` is `''`)
```json
{
  "answers": [
    { "questionId": "q1", "text": "Free-text answer" }
  ]
}
```
