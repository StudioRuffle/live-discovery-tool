import Anthropic from "@anthropic-ai/sdk";
import { toAUDeep } from "./au";
import type { Evidence } from "./evidence";
import {
  MODEL,
  formatItems,
  isInTranscript,
  scrub,
  sharedBlocks,
  type GenerationInput,
  type QuoteRef,
} from "./generate";
import {
  DECISIONS,
  PHASE_NAME,
  PHASE_ORDER,
  blurb,
  type DecisionContent,
  type DecisionSlot,
  type NeverItem,
  type OverviewContent,
} from "./decisions";

// Writes one decision (Call, Rule, Proof and an optional quote) at a time,
// then the headline, phase summaries and "Never do" list from the finished
// decisions. As before, the tool counts and the writer only chooses: figures
// come from the evidence text, quotes are pasted by id or checked against a
// call transcript.

const SYSTEM = `You are a senior brand strategist at Studio Ruffle, a brand studio. You are writing part of a brand strategy that the client will read. It is a short list of decisions. Each decision has a Call (the decision), a Rule (what a designer or copywriter does because of it) and a Proof (why we are confident).

Everything you write must come from the evidence in the conversation: discovery answers from a pre-discovery questionnaire and live workshops, transcripts of conversations with the client, a brand audit and background facts about the client. The counts, rankings and splits were calculated by the tool and are exact. Use them as given.

Rules:
- Never invent a fact, number, name, quote or competitor. If the evidence does not support a claim, do not make it.
- This is client-facing and presents a confident point of view. Never write about what is missing, unknown, unasked, undecided or still to confirm, and never write phrases such as "not asked directly", "not enough evidence", "still open", "one person's view" or "we don't know". Where the evidence is thin, still make the recommendation, and let the Proof state only what the evidence supports.
- Reference a quote by its id (for example q3) in "quoteId" only. Never write an id inside the call, rule or proof. The text in brackets before a quote says what the person was answering; it is context and not part of the quote. You may instead copy one short quote exactly as spoken from a call transcript into "transcriptQuote", with no speaker label. Choose a quote only if it says something the Proof does not, and leave both empty if none fits well.
- Use a quote only if it is a complete, well-formed sentence that reads well on its own in front of a client. Skip any quote with typos, slang, fragments or a missing subject.
- Where the room split on something, recommend the direction the evidence supports most and give the split as a figure in the Proof. Never state as settled a position the room rejected.
- Never name or identify any individual. Refer to groups or roles only.
- Call: one clear statement, no more than 30 words, no question marks.
- Rule: one to three short imperative sentences, specific enough to settle an argument in a design review.
- Proof: one or two sentences, no more than 45 words, using the exact figures from the evidence (for example "5 of 6", "scored 86 out of 100"). Do not restate the call or the rule.
- Write in plain, confident, human language a senior client would respect. Short sentences. Australian English with British spelling (socialise, organisation, colour, centre, analyse, program). Copy a "transcriptQuote" exactly as it appears; its spelling is tidied afterwards. No hype, no jargon, no em dashes, no filler such as "it is important to note".
- The brand is named on the Project line. Write about that brand only. Do not bring in names, audiences, events or facts from another client, and do not assume the brand is an event.
- Do not introduce audience categories the evidence and context do not mention.`;

const DECISION_SCHEMA = {
  type: "object",
  properties: {
    call: { type: "string" },
    rule: { type: "string" },
    proof: { type: "string" },
    quoteId: { type: "string", description: "The id of one discovery quote that best supports this decision, for example q2. Empty string if none fits." },
    transcriptQuote: { type: "string", description: "One short quote copied exactly from a call transcript, no speaker label. Empty string if none, or if quoteId is set." },
  },
  required: ["call", "rule", "proof", "quoteId", "transcriptQuote"],
  additionalProperties: false,
} as const;

// All the discovery evidence, written once and identical for every call so
// it is cached after the first one. The quote ids it hands out are stable
// for the same reason.
function evidenceBlock(evidence: Evidence): { text: string; refs: QuoteRef[] } {
  const refs: QuoteRef[] = [];
  const parts: string[] = [];
  for (const phase of PHASE_ORDER) {
    const items = evidence.items.filter((i) => i.phase === phase && i.respondents > 0);
    if (items.length) parts.push(`# Discovery answers: ${PHASE_NAME[phase]}\n\n${formatItems(items, refs, evidence.imageNotes)}`);
  }
  const other = evidence.items.filter((i) => !i.phase && i.respondents > 0);
  if (other.length) parts.push(`# Discovery answers: other\n\n${formatItems(other, refs, evidence.imageNotes)}`);
  return { text: parts.join("\n\n") || "(No discovery answers yet.)", refs };
}

function sharedWithEvidence(input: GenerationInput) {
  const { text, refs } = evidenceBlock(input.evidence);
  const blocks: Anthropic.ContentBlockParam[] = [
    ...sharedBlocks(input),
    { type: "text", text, cache_control: { type: "ephemeral" } },
  ];
  return { blocks, refs };
}

function parse<T>(response: Anthropic.Message, what: string): T {
  if (response.stop_reason === "refusal") throw new Error(`The model declined to write ${what}.`);
  if (response.stop_reason === "max_tokens") throw new Error(`${what} ran too long and was cut off. Try again.`);
  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
  if (!textBlock) throw new Error("The model returned no text.");
  try {
    return JSON.parse(textBlock.text) as T;
  } catch {
    throw new Error("The model's answer wasn't valid JSON. Try again.");
  }
}

export async function writeDecision(
  client: Anthropic,
  slot: DecisionSlot,
  input: GenerationInput,
  extra?: { instruction?: string; current?: DecisionContent }
): Promise<DecisionContent> {
  const { blocks, refs } = sharedWithEvidence(input);
  const text = [
    `# Write the decision: ${slot.title}`,
    `Phase: ${PHASE_NAME[slot.phase]}. ${blurb(slot.phase, input.projectName)}`,
    `What this decision settles: ${slot.decides}`,
    `How to write the Call: ${slot.call}`,
    `How to write the Rule: ${slot.rule}`,
    extra?.current
      ? `## The current version\nCall: ${extra.current.call}\nRule: ${extra.current.rule}\nProof: ${extra.current.proof}`
      : "",
    extra?.instruction
      ? `## Change requested by Studio Ruffle (follow it, and keep everything the instruction does not touch)\n${extra.instruction}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: DECISION_SCHEMA as unknown as Record<string, unknown> } },
    messages: [{ role: "user", content: [...blocks, { type: "text", text }] }],
  });
  const raw = parse<{ call: string; rule: string; proof: string; quoteId: string; transcriptQuote: string }>(response, slot.title);

  let quote: DecisionContent["quote"];
  const ref = refs.find((r) => r.alias === raw.quoteId);
  if (ref) quote = { text: ref.quote.text, source: ref.quote.source };
  else if (raw.transcriptQuote && isInTranscript(raw.transcriptQuote, input.docs)) {
    quote = { text: raw.transcriptQuote.trim(), source: "From Discovery Conversation" };
  }

  return toAUDeep({ call: scrub(raw.call), rule: scrub(raw.rule), proof: scrub(raw.proof), quote });
}

// --- the headline, the phase summaries and Never do ----------------------

const OVERVIEW_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    northStar: { type: "string" },
    whoYouAre: { type: "string" },
    whatYouBelieve: { type: "string" },
    howYouShowUp: { type: "string" },
    never: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, reason: { type: "string" } },
        required: ["title", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["headline", "northStar", "whoYouAre", "whatYouBelieve", "howYouShowUp", "never"],
  additionalProperties: false,
} as const;

export async function writeOverview(
  client: Anthropic,
  input: GenerationInput,
  decisions: Record<string, DecisionContent>
): Promise<OverviewContent> {
  const { blocks } = sharedWithEvidence(input);
  const written = DECISIONS.filter((d) => decisions[d.id] && !decisions[d.id].excluded)
    .map((d) => {
      const c = decisions[d.id];
      return `### ${PHASE_NAME[d.phase]}: ${d.title}\nCall: ${c.call}\nRule: ${c.rule}\nProof: ${c.proof}`;
    })
    .join("\n\n");

  const text = `# Write the top of the strategy and the Never do list

Here are the finished decisions. Use only these and the evidence.

${written}

Fill the fields like this:
- "headline": the whole strategy as one sentence of no more than 30 words, naming the brand. It should read as who the brand is, in a confident voice, not a slogan.
- "northStar", "whoYouAre", "whatYouBelieve", "howYouShowUp": one summary paragraph each, written as plain sentences about the brand that start with its name or "The" and add up the decisions in that phase. Two or three short sentences, no more than 45 words each, no bullet points. Do not repeat the headline.
- "never": four to six things the brand must never do, drawn from what was ruled out by the room, the audit or the decisions above. "title" is the thing never to do, a short phrase of no more than 10 words. "reason" is one short sentence of evidence for it using exact figures or a short quote from the evidence. Do not repeat a Rule word for word.`;

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: OVERVIEW_SCHEMA as unknown as Record<string, unknown> } },
    messages: [{ role: "user", content: [...blocks, { type: "text", text }] }],
  });
  const raw = parse<{
    headline: string;
    northStar: string;
    whoYouAre: string;
    whatYouBelieve: string;
    howYouShowUp: string;
    never: NeverItem[];
  }>(response, "the overview");

  return toAUDeep({
    headline: scrub(raw.headline),
    phases: {
      north_star: scrub(raw.northStar),
      who_you_are: scrub(raw.whoYouAre),
      what_you_believe: scrub(raw.whatYouBelieve),
      how_you_show_up: scrub(raw.howYouShowUp),
    },
    never: (raw.never ?? []).slice(0, 6).map((n) => ({ title: scrub(n.title), reason: scrub(n.reason) })),
  });
}
