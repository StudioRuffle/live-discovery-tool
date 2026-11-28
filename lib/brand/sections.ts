import type { PhaseId } from "../types";
import type { EvidenceItem } from "./evidence";

// The brand strategy's sections and what each is built from. This is the
// structure agreed for the first brand strategy: four phases, no repeated content, and
// proof points folded into the one-pager.
//
// A "need" is one source a section should be able to draw on. Matching an
// exercise to a need is best-effort (by phase, type and wording of the
// prompt), so the coverage panel shows which exercises it matched and Chris
// can see at a glance if one was missed.

export type SourceKind = "pre" | "live" | "chats" | "audit";

export interface Need {
  source: SourceKind;
  label: string;
  // Exercise needs (pre/live) test the assembled evidence; document needs
  // (chats/audit) are satisfied by an uploaded document of that kind.
  test?: (item: EvidenceItem) => boolean;
}

export interface StrategySection {
  id: string;
  part: PhaseId | "summary";
  number: string;
  title: string;
  question: string;
  needs: Need[];
  derived?: string; // set when the section is written from other sections, with no sources of its own
}

const q = (phase: PhaseId, pattern?: RegExp) => (i: EvidenceItem) =>
  i.type === "question" && i.phase === phase && (!pattern || pattern.test(i.prompt));
const t = (type: EvidenceItem["type"], phase?: PhaseId) => (i: EvidenceItem) =>
  i.type === type && (!phase || i.phase === phase);

export const SECTIONS: StrategySection[] = [
  {
    id: "ambition",
    part: "north_star",
    number: "1.1",
    title: "The ambition",
    question: "What the brand is for in the years ahead, in one sentence with teeth",
    needs: [
      { source: "pre", label: "Ambition and direction answers", test: q("north_star") },
      { source: "pre", label: "Direction points", test: t("point_allocation", "north_star") },
      { source: "live", label: "Ambition lines the room voted on", test: q("north_star", /ambition|years|succeed|headline/i) },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "serves",
    part: "north_star",
    number: "1.2",
    title: "Who the brand serves first",
    question: "Which audience or stakeholder comes first, and who comes second",
    needs: [
      { source: "pre", label: "Whose interests the brand serves", test: q("north_star", /interests|serve/i) },
      { source: "live", label: "Audience points and the priority ranking", test: (i) => i.phase === "north_star" && (i.type === "point_allocation" || i.type === "priority_ranking") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "alignment",
    part: "north_star",
    number: "1.3",
    title: "Where leadership agrees and splits",
    question: "How aligned the team really is",
    needs: [
      { source: "pre", label: "Alignment scale, by role", test: q("north_star", /align/i) },
      { source: "live", label: "Pick-a-side pairs", test: t("values_tension") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "room",
    part: "who_you_are",
    number: "2.1",
    title: "The audience",
    question: "Who the brand is for now and in a year",
    needs: [
      { source: "pre", label: "Audience answers", test: q("who_you_are", /audience|room|type of|who/i) },
      { source: "live", label: "Audience points", test: t("point_allocation", "north_star") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "landscape",
    part: "who_you_are",
    number: "2.2",
    title: "Where the brand sits",
    question: "The brand's position against the competitors",
    needs: [
      { source: "pre", label: "Competitors and what audiences get", test: q("who_you_are", /competi/i) },
      { source: "live", label: "Competitor map", test: t("perceptual_map") },
      { source: "audit", label: "Brand audit" },
    ],
  },
  {
    id: "personality",
    part: "who_you_are",
    number: "2.3",
    title: "Personality",
    question: "Today versus where it should go",
    needs: [
      { source: "pre", label: "Word pairs", test: t("word_choice") },
      { source: "live", label: "Pick-a-side pairs", test: t("values_tension") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "protect",
    part: "who_you_are",
    number: "2.4",
    title: "What to protect and what to change",
    question: "Logo, tagline, colours and traditions",
    needs: [
      { source: "pre", label: "Keep / flexible / kill", test: t("sacred_cows") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "references",
    part: "who_you_are",
    number: "2.5",
    title: "Reference points",
    question: "Brands from any industry people admire",
    needs: [{ source: "pre", label: "Reference brands from respondents", test: t("attendee_references") }],
  },
  {
    id: "beliefs",
    part: "what_you_believe",
    number: "3.1",
    title: "Beliefs and what we stand against",
    question: "The rivals-believe-X, we-reject-it lines",
    needs: [
      { source: "pre", label: "Belief answers", test: q("what_you_believe", /belief/i) },
      { source: "live", label: "Beliefs the room voted on", test: q("what_you_believe", /belief|reject|rival/i) },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "stance",
    part: "what_you_believe",
    number: "3.2",
    title: "The stance",
    question: "The editorial point of view the brand would dare to take",
    needs: [
      { source: "pre", label: "Editorial stance answers", test: q("what_you_believe", /stance|dare|editorial/i) },
      { source: "live", label: "Stances the room voted on", test: q("what_you_believe", /stance|dare|editorial|say/i) },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "voice",
    part: "what_you_believe",
    number: "3.3",
    title: "Voice",
    question: "How the brand is spoken about, and the words never used",
    needs: [
      { source: "pre", label: "Complete-the-sentence answers", test: q("what_you_believe", /sentence|spoken/i) },
      { source: "live", label: "Pick-a-side pairs", test: t("values_tension") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "line",
    part: "what_you_believe",
    number: "3.4",
    title: "Brand line candidates",
    question: "Two or three options, not a final line",
    needs: [
      { source: "pre", label: "Complete-the-sentence answers", test: q("what_you_believe", /sentence|spoken/i) },
      { source: "live", label: "Brand lines the room voted on", test: q("what_you_believe", /line|tagline|sentence|spoken/i) },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "feel",
    part: "how_you_show_up",
    number: "4.1",
    title: "What the brand feels like first",
    question: "Prestige, energy, regenerative, innovation or minimal",
    needs: [
      { source: "pre", label: "Feel ranking", test: t("priority_ranking", "how_you_show_up") },
      { source: "live", label: "Brand-style reactions", test: t("visual_reaction", "how_you_show_up") },
    ],
  },
  {
    id: "territory",
    part: "how_you_show_up",
    number: "4.2",
    title: "Visual territory",
    question: "The look to head towards",
    needs: [
      { source: "pre", label: "Style reactions", test: t("visual_reaction", "how_you_show_up") },
      { source: "live", label: "Brand-style reactions", test: t("visual_reaction", "how_you_show_up") },
      { source: "audit", label: "Brand audit" },
    ],
  },
  {
    id: "colour",
    part: "how_you_show_up",
    number: "4.3",
    title: "Colour and identity direction",
    question: "What to keep and which colours the brand can own",
    needs: [
      { source: "audit", label: "Brand audit (the main source)" },
      { source: "pre", label: "Current colours: keep / kill", test: t("sacred_cows") },
    ],
  },
  {
    id: "moments",
    part: "how_you_show_up",
    number: "4.4",
    title: "Moments that matter",
    question: "Which moments get a showpiece and which stay simple",
    needs: [
      { source: "live", label: "Journey moments", test: t("journey_stage_reaction") },
      { source: "chats", label: "Call transcripts" },
    ],
  },
  {
    id: "rules",
    part: "how_you_show_up",
    number: "4.5",
    title: "Rules for designers",
    question: "Do and don't",
    needs: [],
    derived: "Summarised from sections 1 to 4.4, with no new evidence.",
  },
  {
    id: "one_page",
    part: "summary",
    number: "",
    title: "Strategy on a page",
    question: "The whole strategy in one sentence, a short paragraph, and one sentence per phase",
    needs: [],
    derived: "Written last from the sections above.",
  },
];

export type CoverageStatus = "good" | "thin" | "missing" | "derived";

export interface NeedResult {
  need: Need;
  met: boolean;
  matched: EvidenceItem[]; // exercises that matched, so a missed one is visible
  detail: string;
}

export interface SectionCoverage {
  section: StrategySection;
  status: CoverageStatus;
  results: NeedResult[];
  flags: string[]; // split-room flags from matched exercises
}

export interface CoverageDocs {
  transcripts: number;
  audits: number;
}

// Green needs two independent sources with data, amber one, red none.
export function computeCoverage(items: EvidenceItem[], docs: CoverageDocs): SectionCoverage[] {
  return SECTIONS.map((section) => {
    if (section.derived) return { section, status: "derived" as const, results: [], flags: [] };

    const results: NeedResult[] = section.needs.map((need) => {
      if (need.source === "chats" || need.source === "audit") {
        const count = need.source === "chats" ? docs.transcripts : docs.audits;
        return {
          need,
          met: count > 0,
          matched: [],
          detail: count > 0 ? `${count} uploaded` : "Not uploaded yet",
        };
      }
      const wantDelivery = need.source === "pre" ? "async" : "live";
      const matched = items.filter((i) => i.delivery === wantDelivery && need.test?.(i));
      const withData = matched.filter((i) => i.respondents > 0);
      return {
        need,
        met: withData.length > 0,
        matched,
        detail:
          matched.length === 0
            ? "No matching exercise found"
            : withData.length === 0
              ? "Exercise found, no answers yet"
              : `${withData.length} exercise${withData.length === 1 ? "" : "s"} with answers`,
      };
    });

    const metSources = new Set(results.filter((r) => r.met).map((r) => r.need.source));
    const status: CoverageStatus = metSources.size >= 2 ? "good" : metSources.size === 1 ? "thin" : "missing";
    const flags = results.flatMap((r) => r.matched.flatMap((m) => m.flags.filter((f) => /split|disagree|no agreement|no clear/i.test(f))));
    return { section, status, results, flags: [...new Set(flags)] };
  });
}
