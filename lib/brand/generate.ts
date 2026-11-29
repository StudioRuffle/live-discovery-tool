import Anthropic from "@anthropic-ai/sdk";
import { toAUDeep } from "./au";
import { IMAGE_UNREADABLE, type Evidence, type EvidenceItem, type EvidenceQuote } from "./evidence";
import { SECTIONS, type StrategySection } from "./sections";

// Writes one strategy section at a time from the assembled evidence.
//
// The model never counts and never types a quote: counts, splits and quote
// text come from the evidence (calculated by code), the model chooses which
// quotes to use by id, and any quote lifted from a call transcript is only
// kept if it really appears in that transcript.

// Sonnet keeps a full draft cheap. To use a stronger model for a draft that
// will go to a client, set BRAND_STRATEGY_MODEL (e.g. claude-opus-5-5) in
// .env.local and in Netlify.
export const MODEL = process.env.BRAND_STRATEGY_MODEL?.trim() || "claude-sonnet-5-5";

export interface SectionQuote {
  text: string;
  source: string; // e.g. "From Pre-Discovery Session"
  role?: string;
}

// A "to confirm" item that has been answered. `applied` turns true once the
// section has been written again with the answer in front of the writer.
export interface SectionAnswer {
  question: string;
  answer: string;
  applied: boolean;
}

// Every answer across the draft, handed to each section so the strategy stays
// consistent wherever an answer matters.
export interface ConfirmedAnswer {
  sectionId: string;
  sectionLabel: string;
  question: string;
  answer: string;
}

export const NOT_RELEVANT = "Not relevant. Leave this out and don't raise it again.";

export interface SectionContent {
  headline: string;
  summary: string;
  points: string[];
  quotes: SectionQuote[];
  ourCall: string;
  toConfirm: string[];
  answers?: SectionAnswer[];
  // Which text becomes the section's headline in the final version: its headline (default) or the "Our call" line.
  useOurCall?: boolean;
  // Left out of the final strategy (the client page and PDF). The section and its text are kept.
  excluded?: boolean;
  // The draft as it was before finalising, kept so the strategy can be reopened.
  preFinal?: Omit<SectionContent, "preFinal">;
  basedOn: string; // which sources this section had to work with, set by code
}

export interface GenerationDoc {
  id: string;
  kind: "transcript" | "audit" | "other";
  label: string;
  text: string | null;
  // The original PDF, when it's small enough to hand over whole so charts,
  // swatches and screenshots in an audit are seen and not only its text.
  pdfBase64?: string;
}

export interface GenerationInput {
  projectName: string;
  context: string | null;
  evidence: Evidence;
  docs: GenerationDoc[];
  // Already-written sections, used only by the sections that summarise the rest.
  written: Record<string, SectionContent>;
  // Answers to earlier "to confirm" items, from every section of the draft.
  answers: ConfirmedAnswer[];
}

const SYSTEM = `You are a senior brand strategist at Studio Ruffle, a brand studio. You are drafting one section of a brand strategy that Chris, the studio's director, will edit and then present to the client.

Everything you write must come from the evidence provided in the conversation: discovery answers from a pre-discovery questionnaire and a live workshop, transcripts of conversations with the client, a brand audit, and background facts about the client. The counts, rankings and splits in the evidence were calculated by the tool and are exact. Use them as given.

Rules:
- Never invent a fact, number, name, quote or competitor. If the evidence does not support a claim, do not make it.
- Reference quotes by their id (for example q3) in "quoteIds" only. Never write an id such as q3 inside the headline, summary or points. Do not retype discovery quotes. The text in brackets before a quote says what the person was answering; it is context for you and is not part of the quote. You may also pull short quotes straight from a call transcript, copied exactly as spoken, without the speaker's name or label.
- Image descriptions in the evidence were written by looking at the pictures. Use them alongside what people typed, and say so when the picture and the caption disagree. Describe a picture only as the evidence does; do not add detail the description does not contain.
- Never name or identify any individual. Refer to groups or roles only.
- Where the room is split or only one person has answered, say so plainly and present the options with a recommendation. Do not present a thin result as a finding. Treat a single respondent as one person's view.
- Where the evidence is missing for something this section needs, say what is missing in "toConfirm" instead of filling the gap.
- "toConfirm" is for items specific to this section, at most three. Do not add a note that only one person answered, or that more responses are needed in general: that caveat appears once, on the strategy on a page. You may still say in the summary that a result is one person's view.
- The "ourCall" is Studio Ruffle's recommendation: one clear decision, written as a statement, not a question.
- Write in plain, confident, human language that a senior client would respect. Short sentences. Australian English with British spelling (socialise, organisation, colour, centre, analyse, program). No hype, no jargon, no em dashes, no filler such as "it is important to note".
- Confirmed answers: where the prompt includes a "Confirmed by Studio Ruffle" list, those are facts the team has settled in conversation. Treat them as true, ahead of anything in the evidence that conflicts, and use them wherever they bear on this section, even if they were given for another section. Never put a point in "toConfirm" that a confirmed answer already settles. An answer that says it is not relevant means drop that point and do not raise it again.
- Do not repeat what other sections cover. Stay on this section's question.
- The brand this strategy is for is named on the Project line. Write about that brand only. Do not bring in names, audiences, events or facts from any other client or project, and do not assume the brand is an event.
- Do not introduce stakeholder or audience categories that the evidence and context do not mention. Never ask about sponsors, vendors, agencies, partners, distributors or attendees unless those words appear in the evidence or context for this project; they belong to other kinds of client. A "toConfirm" item must be about a gap in this project's own evidence, phrased in the project's own terms, and never a guess at what kind of business it might be.`;

const SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string", description: "The finding or recommendation for this section in one sentence, no more than 24 words." },
    summary: { type: "string", description: "Two to four sentences explaining what the evidence says and why it leads to the headline." },
    points: {
      type: "array",
      items: { type: "string" },
      description: "Three to five specific supporting points. Each is one or two sentences and uses the evidence, including figures. (The strategy on a page overrides this: exactly four labelled phase lines.)",
    },
    quoteIds: {
      type: "array",
      items: { type: "string" },
      description: "Ids of up to three discovery quotes that best support this section, for example q2. Empty if none fit.",
    },
    transcriptQuotes: {
      type: "array",
      items: { type: "string" },
      description: "Up to two short quotes copied exactly from a call transcript, with no speaker label. Empty if there are no transcripts or none fit.",
    },
    ourCall: { type: "string", description: "Studio Ruffle's recommendation for this section, one or two sentences." },
    toConfirm: {
      type: "array",
      items: { type: "string" },
      description: "Things Chris should check or confirm with the client before this section is shown, including any missing evidence. Empty if nothing.",
    },
  },
  required: ["headline", "summary", "points", "quoteIds", "transcriptQuotes", "ourCall", "toConfirm"],
  additionalProperties: false,
} as const;

// --- choosing and formatting the evidence for one section ----------------

function itemsFor(section: StrategySection, evidence: Evidence) {
  const matched = new Set<string>();
  for (const need of section.needs) {
    if (!need.test) continue;
    for (const item of evidence.items) if (need.test(item) && item.respondents > 0) matched.add(item.exerciseId);
  }
  const primary = evidence.items.filter((i) => matched.has(i.exerciseId));
  // Other answers from the same phase give context but are not the main source.
  const secondary = evidence.items.filter(
    (i) => !matched.has(i.exerciseId) && i.phase === section.part && i.respondents > 0
  );
  return { primary, secondary };
}

function sourceLabel(item: EvidenceItem): string {
  return item.delivery === "live" ? "Live workshop" : "Pre-discovery questionnaire";
}

export interface QuoteRef {
  alias: string;
  quote: EvidenceQuote;
}

export function formatItems(items: EvidenceItem[], refs: QuoteRef[], notes: Record<string, string> = {}): string {
  return items
    .map((item) => {
      const lines = [`### ${sourceLabel(item)}: ${item.prompt} (${item.respondents} ${item.respondents === 1 ? "person" : "people"} answered)`];
      for (const l of item.lines) lines.push(`- ${l}`);
      for (const img of item.images ?? []) {
        const seen = notes[img.url];
        if (seen && seen !== IMAGE_UNREADABLE) lines.push(`- Image "${img.label}" shows: ${seen}`);
      }
      for (const f of item.flags) lines.push(`- Note: ${f}`);
      for (const q of item.quotes) {
        const alias = `q${refs.length + 1}`;
        refs.push({ alias, quote: q });
        const seen = q.imageUrl ? notes[q.imageUrl] : undefined;
        const meta = [q.context, q.role, seen && seen !== IMAGE_UNREADABLE ? `the image they attached shows: ${seen}` : ""].filter(Boolean).join("; ");
        lines.push(`[${alias}]${meta ? ` (${meta})` : ""} "${q.text}"`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

function formatWritten(written: Record<string, SectionContent>, ids: string[]): string {
  return ids
    .filter((id) => written[id])
    .map((id) => {
      const s = SECTIONS.find((x) => x.id === id)!;
      const c = written[id];
      return [
        `### ${s.number} ${s.title}`,
        `Headline: ${c.headline}`,
        ...c.points.map((p) => `- ${p}`),
        `Our call: ${c.ourCall}`,
        c.toConfirm.length ? `To confirm: ${c.toConfirm.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

// The part of the prompt that is identical for every section of a draft:
// the client background and the full text of every document. It's sent
// first, and marked for caching, so a long transcript is paid for once
// and then read cheaply by each of the remaining sections.
export function sharedBlocks(input: GenerationInput): Anthropic.ContentBlockParam[] {
  const blocks: Anthropic.ContentBlockParam[] = [];
  const audit = input.docs.find((d) => d.kind === "audit" && d.pdfBase64);
  if (audit?.pdfBase64) {
    blocks.push({
      type: "document",
      title: audit.label,
      source: { type: "base64", media_type: "application/pdf", data: audit.pdfBase64 },
    });
  }

  const parts: string[] = [`# Project: ${input.projectName}`];
  if (input.context?.trim()) parts.push(`## Background facts about the client (from Studio Ruffle)\n${input.context.trim()}`);

  const transcripts = input.docs.filter((d) => d.kind === "transcript" && d.text);
  if (transcripts.length) {
    parts.push(
      "## Conversation transcripts\n" +
        transcripts.map((d) => `<transcript name="${d.label}">\n${d.text}\n</transcript>`).join("\n\n")
    );
  }
  const others = input.docs.filter((d) => (d.kind === "other" || (d.kind === "audit" && !d.pdfBase64)) && d.text);
  for (const d of others) {
    parts.push(`## ${d.kind === "audit" ? "Brand audit (text only)" : "Document"}: ${d.label}\n${d.text}`);
  }
  if (audit?.pdfBase64) parts.push("The brand audit is attached above as a PDF.");

  blocks.push({ type: "text", text: parts.join("\n\n"), cache_control: { type: "ephemeral" } });
  return blocks;
}

function describeBasis(section: StrategySection, input: GenerationInput, primaryCount: number): string {
  const has = (kind: string) => input.docs.some((d) => d.kind === kind && (d.text || d.pdfBase64));
  const bits: string[] = [];
  const delivered = (d: "async" | "live") =>
    section.needs.some((n) => n.source === (d === "async" ? "pre" : "live")) &&
    itemsFor(section, input.evidence).primary.some((i) => i.delivery === d);
  if (delivered("async")) bits.push("Pre-Discovery answers");
  if (delivered("live")) bits.push("Live workshop answers");
  if (section.needs.some((n) => n.source === "chats") && has("transcript")) bits.push("call transcripts");
  if (section.needs.some((n) => n.source === "audit") && has("audit")) bits.push("brand audit");
  if (section.derived) return "Written from the sections above";
  return bits.length ? `Based on: ${bits.join(", ")}` : primaryCount ? "Based on the answers available" : "No direct evidence yet";
}

function formatConfirmed(answers: ConfirmedAnswer[]): string {
  if (answers.length === 0) return "";
  return [
    "## Confirmed by Studio Ruffle (treat as true)",
    ...answers.map((a) => `- ${a.sectionLabel}: ${a.question}\n  Answer: ${a.answer}`),
  ].join("\n");
}

function buildSectionText(section: StrategySection, input: GenerationInput, refs: QuoteRef[]): string {
  const head = [`# Write section ${section.number ? `${section.number}: ` : ""}${section.title}`, `The question this section answers: ${section.question}`];
  const confirmed = formatConfirmed(input.answers);
  if (confirmed) head.push(confirmed);

  if (section.derived) {
    const ids =
      section.id === "one_page"
        ? SECTIONS.filter((s) => !s.derived).map((s) => s.id).concat("rules")
        : SECTIONS.filter((s) => !s.derived && s.part !== "summary").map((s) => s.id);
    const body = formatWritten(input.written, ids);
    const extra =
      section.id === "one_page"
        ? `Write the strategy on a page. It is the first thing the client reads, so it must be short and easy to scan. Fill the fields like this:
- "headline": the whole strategy in one sentence of no more than 24 words.
- "summary": one short paragraph of two or three sentences on who the brand is and where it is heading. Put any caveat about thin evidence here, once.
- "points": exactly four items and nothing else, in this order, each starting with its label exactly as written, a colon and a space: "North Star: ...", "Who You Are: ...", "What You Believe: ...", "How You Show Up: ...". Each is ONE high-level sentence, no more than 25 words, giving the single most important conclusion for that phase. Do not use any other labels (no Promise, Audience, Personality, Voice or Proof point lines) and do not add further points.
- "ourCall": the one decision the client is being asked to sign off.
- No quotes: leave quoteIds and transcriptQuotes empty.`
        : `Write practical rules for the designers who will build the brand. Use the "points" as "Do: ..." and "Don't: ..." lines, up to four of each, each one specific enough to settle an argument in a design review. Draw only from the sections below.`;
    return [...head, extra, "## The written sections", body || "(No sections have been written yet.)"].join("\n\n");
  }

  const { primary, secondary } = itemsFor(section, input.evidence);
  const out = [...head, `## Main evidence for this section`, primary.length ? formatItems(primary, refs, input.evidence.imageNotes) : "(No discovery answers directly cover this section.)"];
  if (secondary.length) out.push("## Other answers from the same phase, for context only", formatItems(secondary, refs, input.evidence.imageNotes));
  return out.join("\n\n");
}

// --- verification --------------------------------------------------------

function normalise(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// The writer is told never to mention quote ids in its prose; this removes
// any that slip through, such as "(q5)" or "(q2, q3)".
export function scrub(text: string): string {
  return text.replace(/\s*\(\s*q\d+(?:\s*,\s*q\d+)*\s*\)/g, "").trim();
}

export function isInTranscript(quote: string, docs: GenerationDoc[]): boolean {
  const q = normalise(quote);
  if (q.length < 12) return false;
  return docs.some((d) => d.kind === "transcript" && d.text && normalise(d.text).includes(q));
}

// --- the call ------------------------------------------------------------

interface RawSection {
  headline: string;
  summary: string;
  points: string[];
  quoteIds: string[];
  transcriptQuotes: string[];
  ourCall: string;
  toConfirm: string[];
}

export async function writeSection(
  client: Anthropic,
  section: StrategySection,
  input: GenerationInput
): Promise<SectionContent> {
  const refs: QuoteRef[] = [];
  const sectionText = buildSectionText(section, input, refs);
  const { primary } = section.derived ? { primary: [] as EvidenceItem[] } : itemsFor(section, input.evidence);

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> } },
    messages: [
      {
        role: "user",
        content: [...sharedBlocks(input), { type: "text", text: sectionText }],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error("The model declined to write this section.");
  if (response.stop_reason === "max_tokens") throw new Error("The section ran too long and was cut off. Try again.");

  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
  if (!textBlock) throw new Error("The model returned no text.");
  let raw: RawSection;
  try {
    raw = JSON.parse(textBlock.text) as RawSection;
  } catch {
    throw new Error("The model's answer wasn't valid JSON. Try again.");
  }

  const quotes: SectionQuote[] = [];
  for (const id of raw.quoteIds ?? []) {
    const ref = refs.find((r) => r.alias === id);
    if (ref && !quotes.some((q) => q.text === ref.quote.text)) {
      quotes.push({ text: ref.quote.text, source: ref.quote.source, role: ref.quote.role });
    }
  }
  const dropped: string[] = [];
  for (const text of raw.transcriptQuotes ?? []) {
    if (isInTranscript(text, input.docs)) quotes.push({ text: text.trim(), source: "From Discovery Conversation" });
    else dropped.push(text);
  }

  const toConfirm = [...(raw.toConfirm ?? [])];
  if (dropped.length) toConfirm.push(`${dropped.length} quote${dropped.length === 1 ? "" : "s"} the writer proposed couldn't be matched to a transcript and was left out.`);

  const answers: SectionAnswer[] = input.answers
    .filter((a) => a.sectionId === section.id)
    .map((a) => ({ question: a.question, answer: a.answer, applied: true }));

  return toAUDeep({
    headline: scrub(raw.headline),
    summary: scrub(raw.summary),
    points: (raw.points ?? []).map(scrub).filter(Boolean),
    quotes,
    ourCall: scrub(raw.ourCall),
    toConfirm: toConfirm.map(scrub),
    answers,
    basedOn: describeBasis(section, input, primary.length),
  });
}


// --- changing chosen parts on request -----------------------------------

// Parts are named "headline", "summary", "ourCall" or "point:<index>".
const REVISE_SYSTEM = `You are a senior brand strategist at Studio Ruffle editing part of a written brand strategy. Chris, the studio's director, has selected some parts and told you what to change.

Rules:
- Change only the selected parts and do exactly what the instruction asks. Everything else is shown for context and must not be touched.
- Chris's instruction is the authority. Do not invent facts, numbers, names or quotes beyond the current text and the instruction.
- Keep each part's length and style: a headline is one sentence of at most 24 words; a phase line keeps its label (for example "North Star:") and stays within 25 words; plain, direct language, no filler.
- Write about the brand named on the Project line only.
- Write in Australian English with British spelling (socialise, organisation, colour, centre, analyse, program).
- Return one entry for every selected part, using the part name exactly as given.`;

const REVISE_SCHEMA = {
  type: "object",
  properties: {
    changes: {
      type: "array",
      items: {
        type: "object",
        properties: { part: { type: "string" }, text: { type: "string" } },
        required: ["part", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["changes"],
  additionalProperties: false,
} as const;

export async function reviseParts(
  client: Anthropic,
  input: { projectName: string; context: string | null; content: SectionContent; parts: string[]; instruction: string }
): Promise<SectionContent> {
  const { content: c } = input;
  const valid = input.parts.filter((p) => p === "headline" || p === "summary" || p === "ourCall" || (/^point:\d+$/.test(p) && c.points[Number(p.slice(6))] !== undefined));
  if (valid.length === 0) throw new Error("Select something to change first.");

  const label = (p: string) => (p === "ourCall" ? "Our call" : p === "headline" ? "Headline" : p === "summary" ? "Paragraph" : `Phase line ${Number(p.slice(6)) + 1}`);
  const current = (p: string) => (p === "headline" ? c.headline : p === "summary" ? c.summary : p === "ourCall" ? c.ourCall : c.points[Number(p.slice(6))]);
  const all = ["headline", "summary", ...c.points.map((_, i) => `point:${i}`), "ourCall"];

  const text = [
    `Project: ${input.projectName}`,
    input.context ? `Background: ${input.context}` : "",
    "",
    "## The whole piece as it stands",
    ...all.map((p) => `[${p}] ${label(p)}${valid.includes(p) ? " (SELECTED)" : ""}: ${current(p)}`),
    "",
    `## Parts to change: ${valid.join(", ")}`,
    `## What Chris wants changed`,
    input.instruction,
  ].filter((l) => l !== "").join("\n");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: REVISE_SYSTEM,
    output_config: { effort: "low", format: { type: "json_schema", schema: REVISE_SCHEMA as unknown as Record<string, unknown> } },
    messages: [{ role: "user", content: text }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined to make that change.");
  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
  if (!textBlock) throw new Error("The model returned no text.");
  let raw: { changes: { part: string; text: string }[] };
  try {
    raw = JSON.parse(textBlock.text);
  } catch {
    throw new Error("The model's answer wasn't valid JSON. Try again.");
  }

  // Only the selected parts are ever replaced, whatever the model returns.
  const next: SectionContent = { ...c, points: [...c.points] };
  for (const change of raw.changes ?? []) {
    if (!valid.includes(change.part)) continue;
    const value = scrub(String(change.text ?? ""));
    if (!value) continue;
    if (change.part === "headline") next.headline = value;
    else if (change.part === "summary") next.summary = value;
    else if (change.part === "ourCall") next.ourCall = value;
    else {
      const i = Number(change.part.slice(6));
      // A phase line keeps its "North Star:" style label so the page can lay it out.
      const label = /^([^:]{2,30}):/.exec(c.points[i])?.[0];
      next.points[i] = label && !value.toLowerCase().startsWith(label.toLowerCase()) ? `${label} ${value}` : value;
    }
  }
  return toAUDeep(next);
}

