-- Live Workshop exercises (values_tension, word_choice, keep_cut,
-- visual_reaction, perceptual_map, priority_ranking) had no way to show
-- attendees any framing/guide copy before the interactive part - unlike
-- questionnaire questions, which already have `help` inline in their own
-- config. This adds the same capability as a real column (parallel to
-- `phase`), since it's a structural per-exercise field rather than
-- something specific to any one exercise type's own config shape.

alter table exercises add column intro_text text;
