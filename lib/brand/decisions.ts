import type { PhaseId } from "../types";

// The brand strategy as a set of decisions. Every client gets the same
// fourteen slots under the four phases, and each slot is written as three
// short parts: the Call (the decision), the Rule (what a designer or
// copywriter does because of it) and the Proof (the evidence, with a quote
// where one fits). On top sit the headline, one summary per phase and a
// short "Never do" list.
//
// This replaces the seventeen-section generator in sections.ts for new
// drafts. Older drafts keep working from sections.ts.

export const FORMAT = "decisions" as const;

export interface DecisionSlot {
  id: string;
  phase: PhaseId;
  title: string; // the label shown on the page
  decides: string; // what this slot has to settle, handed to the writer
  call: string; // how to write the Call for this slot
  rule: string; // how to write the Rule for this slot
}

export const DECISIONS: DecisionSlot[] = [
  {
    id: "ambition",
    phase: "north_star",
    title: "Ambition",
    decides: "What the brand is for in the years ahead, said with conviction.",
    call: "One sentence that starts with 'To be' or 'To' and says what position the brand is working towards. It must stand for something, not just 'do business' or 'bring people together'.",
    rule: "What the brand's story is built around, and what it is never the headline.",
  },
  {
    id: "audience",
    phase: "north_star",
    title: "Audience",
    decides: "Who the brand serves first, second and third, and who it is opening up to.",
    call: "The order of audiences and any deliberate shift in who is in the room (for example new types joining), with the largest group named if the evidence shows one.",
    rule: "Who the work speaks to first, how newer audiences are shown, and which group never leads a headline or hero.",
  },
  {
    id: "success",
    phase: "north_star",
    title: "What Success Looks Like",
    decides: "How the client will know the brand is working.",
    call: "What people say or do when it works, using the outcomes the room ranked highest. Plain, observable, no metrics jargon.",
    rule: "What to lead with in campaigns and content as proof the brand works, and what to never lead with (for example raw attendance numbers).",
  },
  {
    id: "personality",
    phase: "who_you_are",
    title: "Personality",
    decides: "The few traits that describe the brand's character.",
    call: "Three or four traits in one sentence, taken from the dials and word pairs the room settled on, with how serious or playful it is.",
    rule: "The three or four ways this character must never come across (for example 'never elite or exclusive').",
  },
  {
    id: "difference",
    phase: "who_you_are",
    title: "Point of Difference",
    decides: "What the brand owns that its rivals do not.",
    call: "One sentence naming what is distinctive about the brand compared with named rivals, based on what is actually true of it today.",
    rule: "What to show to make the difference visible, and what never to compete on.",
  },
  {
    id: "keep_change",
    phase: "who_you_are",
    title: "Keep & Change",
    decides: "What stays in the existing brand and what goes.",
    call: "A short run of instructions, one per asset the room voted on (logo, tagline, colours and so on): keep, drop or refresh.",
    rule: "Anything that must be retired, and where it must be removed.",
  },
  {
    id: "belief",
    phase: "what_you_believe",
    title: "Belief",
    decides: "What the brand stands for at its core.",
    call: "The belief the room chose and the one thing that keeps it alive, in one or two sentences. Use the room's own conclusions, including any condition they attached.",
    rule: "What leads and what must be shown every year to keep the belief true.",
  },
  {
    id: "brand_line",
    phase: "what_you_believe",
    title: "Brand Line",
    decides: "The line to stand behind.",
    call: "The brand line itself in quotation marks, exactly as chosen. If none was chosen, the strongest line from the evidence.",
    rule: "How the line is used across everything, and the limit on what it promises.",
  },
  {
    id: "tone",
    phase: "how_you_show_up",
    title: "Tone of Voice",
    decides: "How the brand sounds in writing.",
    call: "One or two short sentences: the main tone, how much play is allowed, and what it never does (for example 'No fluff').",
    rule: "Concrete copywriting rules: sentence length, headline length, how the brand name is used, when a playful line is allowed, what to avoid.",
  },
  {
    id: "photos",
    phase: "how_you_show_up",
    title: "Photos",
    decides: "How the brand is photographed.",
    call: "The modes of photography (for example candid versus staged), stated plainly, built from what the brand does best and what people remember.",
    rule: "What to put in frame, how to shoot it, and the specific shots never to use.",
  },
  {
    id: "colour",
    phase: "how_you_show_up",
    title: "Colour",
    decides: "The colour direction.",
    call: "One sentence on the colour direction and how it sits against the competitors' colours in the audit.",
    rule: "Colours never to use, and how a lead colour and a wider palette work together.",
  },
  {
    id: "motion",
    phase: "how_you_show_up",
    title: "Motion",
    decides: "How the brand moves.",
    call: "One sentence on the character of movement the room reacted to.",
    rule: "How type and imagery move, when to hold still, and what motion to avoid.",
  },
  {
    id: "type_layout",
    phase: "how_you_show_up",
    title: "Type & Layout",
    decides: "How type and layout behave.",
    call: "One or two sentences on type weight, scale and layout structure that fit the brand and set it apart from the competitors in the audit.",
    rule: "How big headlines go, what the layouts do, where legibility matters, and the layouts and typefaces to avoid.",
  },
  {
    id: "lens",
    phase: "how_you_show_up",
    title: "Innovative & Bright",
    decides: "The quality that should run through the whole look, and how to explore it.",
    call: "The one quality the look is built with in mind (the top-ranked mood or word) and that its exact form is explored as concepts are built.",
    rule: "How every concept applies it and is tested, and what it must not look like.",
  },
];

// Written from the decisions above, once they exist.
export const OVERVIEW_ID = "overview";
export const NEVER_ID = "never_do";

export const PHASE_ORDER: PhaseId[] = ["north_star", "who_you_are", "what_you_believe", "how_you_show_up"];

// The line under each phase title. {brand} is the project name.
export const PHASE_BLURB: Record<PhaseId, string> = {
  north_star: "Where is {brand} going, for who and how do we know we're on the right track.",
  who_you_are: "What is {brand} like, and what does it own that its rivals don't?",
  what_you_believe: "What does {brand} stand for, and a line to stand behind.",
  how_you_show_up: "How does {brand} sound, look and move, given everything above?",
};

export const PHASE_NAME: Record<PhaseId, string> = {
  north_star: "North Star",
  who_you_are: "Who You Are",
  what_you_believe: "What You Believe",
  how_you_show_up: "How You Show Up",
};

// The brand's own name, for sentences like "Where is EDGE going". A project is often named
// "EDGE Brand Strategy - Official", which would read badly in a sentence.
export function shortBrand(projectName: string): string {
  const short = projectName.replace(/\s*[-\u2013\u2014:|]?\s*brand\s+strategy\b.*$/i, "").trim();
  return short || projectName.trim();
}

export function blurb(phase: PhaseId, brand: string): string {
  return PHASE_BLURB[phase].replace("{brand}", brand);
}

// What a written decision holds.
export interface DecisionContent {
  call: string;
  rule: string;
  proof: string;
  quote?: { text: string; source: string };
  excluded?: boolean; // left out of the client page
}

export interface NeverItem {
  title: string; // the thing never to do
  reason: string; // the evidence behind it, one sentence
}

export interface OverviewContent {
  headline: string;
  phases: Record<PhaseId, string>; // one summary sentence per phase
  never: NeverItem[];
  text?: Record<string, string>; // the rest of the page's wording, where changed (see view.ts)
}

export const emptyDecision = (): DecisionContent => ({ call: "", rule: "", proof: "" });
