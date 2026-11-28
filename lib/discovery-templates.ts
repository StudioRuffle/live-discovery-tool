import type {
  AttendeeReferencesConfig,
  ColourReactionConfig,
  CompetitiveRatingMatrixConfig,
  ExerciseType,
  GalleryChoiceConfig,
  GallerySortConfig,
  PairExerciseConfig,
  PerceptualMapConfig,
  PhaseId,
  PointAllocationConfig,
  PriorityRankingConfig,
  QuestionItemConfig,
  StageReactionConfig,
  VisualReactionConfig,
} from "./types";

// The fixed content behind the "Build Pre-Discovery" / "Build Live
// Discovery" buttons (session-builder.tsx's BuildTemplateButtons, actioned
// by template-actions.ts) - lets a facilitator scaffold a whole discovery
// in one click, then edit each item's real content afterward, instead of
// building 25+ items by hand every time. Every entry here matches the
// `exercises` insert shape used by every create*Exercise action, minus
// `id`/`session_id`/`discovery_id`/`position`/`delivery`, which the
// template action fills in.
export interface TemplateItem {
  type: ExerciseType;
  phase: PhaseId | null;
  intro_text?: string | null;
  config: unknown;
}

function id() {
  return crypto.randomUUID();
}

function textQuestion(text: string): QuestionItemConfig {
  return { text, kind: "text" };
}

// The exact 25 items from the published standard discovery template
// (https://claude.ai/artifact/SZoUzA8RuEtcqrKvKrnh96) - 6 North Star, 6
// Who You Are, 6 What You Believe, 7 How You Show Up. No default images,
// swatches, or competitor names are seeded beyond a small set of clearly
// generic starting labels - every gallery-based item is scaffolded empty
// (same as createVisualReactionExercise today) for the facilitator to
// fill in with real client assets afterward.
export const PRE_DISCOVERY_TEMPLATE: TemplateItem[] = [
  // --- North Star ---
  {
    type: "question",
    phase: "north_star",
    config: textQuestion(
      "In one sentence: if this event succeeds beyond expectation in three years, what does that actually look like?"
    ),
  },
  {
    type: "priority_ranking",
    phase: "north_star",
    config: {
      items: [
        { id: id(), label: "Grow attendance" },
        { id: id(), label: "Deepen relationships" },
        { id: id(), label: "Generate revenue" },
        { id: id(), label: "Elevate industry standing" },
        { id: id(), label: "Build community" },
      ],
    } satisfies PriorityRankingConfig,
  },
  {
    type: "point_allocation",
    phase: "north_star",
    intro_text: "Split 100 points across these same five goals.",
    config: {
      totalPoints: 100,
      items: [
        { id: id(), label: "Grow attendance" },
        { id: id(), label: "Deepen relationships" },
        { id: id(), label: "Generate revenue" },
        { id: id(), label: "Elevate industry standing" },
        { id: id(), label: "Build community" },
      ],
    } satisfies PointAllocationConfig,
  },
  {
    type: "question",
    phase: "north_star",
    config: {
      text: "This event exists primarily to serve:",
      kind: "choice",
      options: [
        "Our organisation's commercial goals",
        "The industry's shared progress",
        "Our community's relationships",
      ],
      allowNote: true,
    } satisfies QuestionItemConfig,
  },
  {
    type: "question",
    phase: "north_star",
    config: {
      text: "How aligned is your leadership team already on this ambition?",
      kind: "scale",
      scaleMin: 1,
      scaleMax: 5,
      minLabel: "Not aligned",
      maxLabel: "Fully aligned",
    } satisfies QuestionItemConfig,
  },
  {
    type: "question",
    phase: "north_star",
    config: textQuestion("What would your biggest competitor secretly love to steal from your programme?"),
  },

  // --- Who You Are ---
  {
    type: "word_choice",
    phase: "who_you_are",
    config: {
      pairs: [
        { id: id(), left: "Established", right: "Reinventing" },
        { id: id(), left: "Formal", right: "Relaxed" },
        { id: id(), left: "Exclusive", right: "Open" },
        { id: id(), left: "Serious", right: "Playful" },
        { id: id(), left: "Refined", right: "Raw" },
        { id: id(), left: "Loud", right: "Confident" },
        { id: id(), left: "Polished", right: "Handmade" },
        { id: id(), left: "Minimal", right: "Maximal" },
        { id: id(), left: "Calm", right: "Electric" },
        { id: id(), left: "Provocative", right: "Reassuring" },
      ],
    } satisfies PairExerciseConfig,
  },
  {
    type: "attendee_references",
    phase: "who_you_are",
    intro_text: "Share 2–3 brands or events, any industry, that you admire, and tell us why. Paste a link or upload an image.",
    config: { maxReferences: 3 } satisfies AttendeeReferencesConfig,
  },
  {
    type: "question",
    phase: "who_you_are",
    config: {
      text: "Which room is this event?",
      kind: "choice",
      options: ["The invitation-only leadership room", "The broad industry tent", "The curated crossroad"],
    } satisfies QuestionItemConfig,
  },
  {
    type: "question",
    phase: "who_you_are",
    config: textQuestion(
      "Picture a first-time attendee from a newer part of your industry. What do you want them to feel walking in?"
    ),
  },
  {
    type: "question",
    phase: "who_you_are",
    config: {
      text: "Where does this event sit on each of these?",
      kind: "scales",
      rows: [
        { id: id(), label: "Formal ↔ Casual" },
        { id: id(), label: "Serious ↔ Playful" },
        { id: id(), label: "Established ↔ Reinventing" },
        { id: id(), label: "Minimal ↔ Maximal" },
      ],
    } satisfies QuestionItemConfig,
  },
  {
    type: "question",
    phase: "who_you_are",
    config: {
      text: "Complete the sentence.",
      kind: "fill",
      template: "[Event] is ___, not ___.",
      count: 1,
      blankWidth: "sm",
    } satisfies QuestionItemConfig,
  },

  // --- What You Believe ---
  {
    type: "question",
    phase: "what_you_believe",
    config: textQuestion("Name a belief a competing event in your space operates on that you'd explicitly reject."),
  },
  {
    type: "question",
    phase: "what_you_believe",
    config: {
      text: "How much do you agree with each of these?",
      kind: "scales",
      rows: [
        {
          id: id(),
          label: "This industry rewards the loudest voice in the room, not the best idea",
          minLabel: "Disagree",
          maxLabel: "Agree",
        },
        {
          id: id(),
          label: "Attendees should leave with new relationships, not just new information",
          minLabel: "Disagree",
          maxLabel: "Agree",
        },
        {
          id: id(),
          label: "A polished surface matters less than a genuine point of view",
          minLabel: "Disagree",
          maxLabel: "Agree",
        },
        {
          id: id(),
          label: "This event should challenge its audience sometimes, not just please them",
          minLabel: "Disagree",
          maxLabel: "Agree",
        },
        { id: id(), label: "Exclusivity is a feature, not a flaw", minLabel: "Disagree", maxLabel: "Agree" },
      ],
    } satisfies QuestionItemConfig,
  },
  {
    type: "question",
    phase: "what_you_believe",
    config: {
      text: "Complete the sentence.",
      kind: "fill",
      template: "We believe the [industry]'s future depends on ___.",
      count: 1,
      blankWidth: "lg",
    } satisfies QuestionItemConfig,
  },
  {
    type: "question",
    phase: "what_you_believe",
    config: {
      text: "What should the programme be led by?",
      kind: "wordbank",
      wordOptions: [
        "What the audience already wants",
        "What we believe they need to hear",
        "What moves the industry forward",
      ],
      wordGroups: [{ id: id(), label: "Pick one", max: 1 }],
    } satisfies QuestionItemConfig,
  },
  {
    type: "dos_and_donts",
    phase: "what_you_believe",
    intro_text: 'Mark each reference as "never us" or "core to us."',
    config: {
      images: [],
      buckets: [
        { id: id(), label: "Never us" },
        { id: id(), label: "Core to us" },
      ],
    } satisfies GallerySortConfig,
  },
  {
    type: "question",
    phase: "what_you_believe",
    config: textQuestion(
      "If this event took an editorial stance on where the industry is heading, what would it dare to say?"
    ),
  },

  // --- How You Show Up ---
  {
    type: "moodboard_sort",
    phase: "how_you_show_up",
    intro_text: "Sort each visual reference into yes, no, or maybe.",
    config: {
      images: [],
      buckets: [
        { id: id(), label: "Yes" },
        { id: id(), label: "No" },
        { id: id(), label: "Maybe" },
      ],
    } satisfies GallerySortConfig,
  },
  {
    type: "colour_reaction",
    phase: "how_you_show_up",
    config: {
      swatches: [
        { id: id(), hex: "#FF2252" },
        { id: id(), hex: "#3F0315" },
        { id: id(), hex: "#F4F1EA" },
        { id: id(), hex: "#1E2A3A" },
        { id: id(), hex: "#E8B34C" },
        { id: id(), hex: "#2D6A4F" },
      ],
    } satisfies ColourReactionConfig,
  },
  {
    type: "word_to_image_bridge",
    phase: "how_you_show_up",
    intro_text:
      'Which of these images feels most "Bold"? Swap this word for whatever came out on top earlier in the session.',
    config: { images: [], prompt: "Bold" } satisfies GalleryChoiceConfig,
  },
  {
    type: "visual_reaction",
    phase: "how_you_show_up",
    intro_text: "React to these venue, stage, and signage references.",
    config: { images: [] } satisfies VisualReactionConfig,
  },
  {
    type: "typography_pairing",
    phase: "how_you_show_up",
    intro_text: "Pick the type pairing that feels most right.",
    config: { images: [] } satisfies GalleryChoiceConfig,
  },
  {
    type: "journey_stage_reaction",
    phase: "how_you_show_up",
    config: {
      stages: [
        { id: id(), label: "Pre-event comms" },
        { id: id(), label: "Arrival" },
        { id: id(), label: "Day one" },
        { id: id(), label: "Networking" },
        { id: id(), label: "Close" },
      ],
    } satisfies StageReactionConfig,
  },
  {
    type: "priority_ranking",
    phase: "how_you_show_up",
    config: {
      items: [
        { id: id(), label: "Production value" },
        { id: id(), label: "Content & speakers" },
        { id: id(), label: "Relationships & networking" },
        { id: id(), label: "Physical space & design" },
      ],
    } satisfies PriorityRankingConfig,
  },
];

// The live-call-only tools named in the artifact's closing note - run
// together with a facilitator in the room, discussed as a group rather
// than answered solo. Left phase-unassigned (shows under "Unassigned" in
// the builder) since these are ad hoc live tools, not phase-structured
// content. Placeholder axis/competitor/trait labels throughout, same
// "generic starting point, edit after" approach as the gallery types.
export const LIVE_DISCOVERY_TEMPLATE: TemplateItem[] = [
  {
    type: "perceptual_map",
    phase: null,
    intro_text: "Place the brand and its competitors together, live, and discuss.",
    config: {
      xAxis: { left: "Established", right: "Reinventing" },
      yAxis: { bottom: "Formal", top: "Playful" },
      competitors: [
        { id: id(), name: "Us" },
        { id: id(), name: "Competitor 1" },
        { id: id(), name: "Competitor 2" },
      ],
    } satisfies PerceptualMapConfig,
  },
  {
    type: "priority_ranking",
    phase: null,
    intro_text: "Rank these as a group, live — which trade-off are you making first?",
    config: {
      items: [
        { id: id(), label: "Speed to market" },
        { id: id(), label: "Creative ambition" },
        { id: id(), label: "Budget efficiency" },
        { id: id(), label: "Stakeholder buy-in" },
      ],
    } satisfies PriorityRankingConfig,
  },
  {
    type: "competitive_rating_matrix",
    phase: null,
    intro_text: "Rate every competitor against every trait, together, and discuss where the gaps are.",
    config: {
      competitors: [
        { id: id(), name: "Us" },
        { id: id(), name: "Competitor 1" },
        { id: id(), name: "Competitor 2" },
      ],
      traits: [
        { id: id(), label: "Innovation" },
        { id: id(), label: "Credibility" },
        { id: id(), label: "Energy" },
        { id: id(), label: "Exclusivity" },
      ],
    } satisfies CompetitiveRatingMatrixConfig,
  },
];
