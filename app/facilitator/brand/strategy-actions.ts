"use server";

import Anthropic from "@anthropic-ai/sdk";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnthropic } from "@/lib/brand/anthropic-client";
import { assembleEvidence, undescribedImages, type Evidence } from "@/lib/brand/evidence";
import { describeImages } from "@/lib/brand/describe-images";
import { NOT_RELEVANT, reviseParts, writeSection, type ConfirmedAnswer, type GenerationDoc, type SectionAnswer, type SectionContent } from "@/lib/brand/generate";
import { SECTIONS } from "@/lib/brand/sections";
import { DECISIONS, FORMAT, OVERVIEW_ID } from "@/lib/brand/decisions";
import { requireFacilitator } from "../actions";

const BUCKET = "brand-documents";
// Above this a PDF is read as extracted text only, to stay inside the
// request size the API accepts once it's base64-encoded.
const MAX_NATIVE_PDF_BYTES = 20 * 1024 * 1024;

export async function saveProjectContext(formData: FormData) {
  await requireFacilitator();
  const projectId = String(formData.get("project_id") ?? "");
  if (!projectId) return;
  const context = String(formData.get("context") ?? "").trim();
  const supabase = createAdminClient();
  const { error } = await supabase.from("brand_projects").update({ context: context || null }).eq("id", projectId);
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/brand/${projectId}`);
}

export async function createStrategy(formData: FormData) {
  await requireFacilitator();
  const projectId = String(formData.get("project_id") ?? "");
  if (!projectId) return;
  const supabase = createAdminClient();

  const { data: picked, error: pickedError } = await supabase
    .from("brand_project_sessions")
    .select("session_id")
    .eq("project_id", projectId);
  if (pickedError) throw new Error(pickedError.message);
  const sessionIds = (picked ?? []).map((p) => p.session_id as string);
  if (sessionIds.length === 0) throw new Error("Tick at least one session first.");

  const evidence = await assembleEvidence(supabase, sessionIds);
  // New drafts are written as the fourteen-decision strategy.
  evidence.format = FORMAT;

  // Optionally bring over the answered "to confirm" items from an earlier
  // draft of this project, so they don't have to be answered again.
  const carryFrom = String(formData.get("carry_from") ?? "");
  if (carryFrom) {
    const { data: source } = await supabase.from("brand_strategies").select("id").eq("id", carryFrom).eq("project_id", projectId).maybeSingle();
    if (source) {
      const { data: rows } = await supabase.from("brand_strategy_sections").select("section_id, content").eq("strategy_id", source.id);
      const carried: NonNullable<Evidence["carriedAnswers"]> = [];
      for (const r of rows ?? []) {
        for (const a of (r.content as SectionContent | null)?.answers ?? []) {
          carried.push({ sectionId: r.section_id as string, question: a.question, answer: a.answer });
        }
      }
      if (carried.length) evidence.carriedAnswers = carried;
    }
  }

  // Number from the highest existing draft, not the count, so deleting an
  // older draft never makes a new one reuse a name.
  const { data: existing } = await supabase.from("brand_strategies").select("name").eq("project_id", projectId);
  const highest = Math.max(0, ...(existing ?? []).map((r) => Number(/^Draft (\d+)$/.exec(r.name as string)?.[1] ?? 0)));
  const name = `Draft ${highest + 1}`;

  const { data: strategy, error } = await supabase
    .from("brand_strategies")
    .insert({ project_id: projectId, name, evidence })
    .select("id")
    .single();
  if (error || !strategy) throw new Error(error?.message ?? "Couldn't start the draft");

  const { error: sectionsError } = await supabase
    .from("brand_strategy_sections")
    .insert([...DECISIONS.map((d) => d.id), OVERVIEW_ID].map((id) => ({ strategy_id: strategy.id, section_id: id })));
  if (sectionsError) throw new Error(sectionsError.message);

  redirect(`/facilitator/brand/${projectId}/strategy/${strategy.id}`);
}

export async function deleteStrategy(formData: FormData) {
  await requireFacilitator();
  const strategyId = String(formData.get("strategy_id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  if (!strategyId) return;
  const supabase = createAdminClient();
  const { error } = await supabase.from("brand_strategies").delete().eq("id", strategyId);
  if (error) throw new Error(error.message);
  revalidatePath(`/facilitator/brand/${projectId}`);
  redirect(`/facilitator/brand/${projectId}`);
}

async function loadDocs(
  supabase: ReturnType<typeof createAdminClient>,
  projectId: string
): Promise<GenerationDoc[]> {
  const { data, error } = await supabase
    .from("brand_documents")
    .select("id, kind, label, extracted_text, mime_type, file_name, storage_path, size_bytes")
    .eq("project_id", projectId)
    .order("created_at");
  if (error) throw new Error(error.message);

  const docs: GenerationDoc[] = [];
  for (const d of data ?? []) {
    const doc: GenerationDoc = {
      id: d.id as string,
      kind: d.kind as GenerationDoc["kind"],
      label: d.label as string,
      text: (d.extracted_text as string | null) ?? null,
    };
    const isPdf = /\.pdf$/i.test(d.file_name as string);
    if (doc.kind === "audit" && isPdf && d.storage_path && (d.size_bytes as number | null) && (d.size_bytes as number) <= MAX_NATIVE_PDF_BYTES) {
      const { data: file } = await supabase.storage.from(BUCKET).download(d.storage_path as string);
      if (file) doc.pdfBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    }
    docs.push(doc);
  }
  return docs;
}

export interface SectionResult {
  ok: boolean;
  error?: string;
  content?: SectionContent;
}

// Writes one section and saves it. Called once per section from the draft
// page, so each call is a short request of its own.
export async function generateSection(input: { strategyId: string; sectionId: string }): Promise<SectionResult> {
  await requireFacilitator();
  const section = SECTIONS.find((s) => s.id === input.sectionId);
  if (!section) return { ok: false, error: "Unknown section" };
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, error: "ANTHROPIC_API_KEY isn't set. Add it to .env.local (and to Netlify) and restart." };
  }

  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.sectionId };

  try {
    const { data: strategy, error } = await supabase
      .from("brand_strategies")
      .select("id, project_id, evidence")
      .eq("id", input.strategyId)
      .single();
    if (error || !strategy) throw new Error(error?.message ?? "Draft not found");

    await supabase
      .from("brand_strategy_sections")
      .update({ status: "generating", error: null, updated_at: new Date().toISOString() })
      .match(key);

    const [{ data: project }, docs, { data: rows }] = await Promise.all([
      supabase.from("brand_projects").select("name, context").eq("id", strategy.project_id).single(),
      loadDocs(supabase, strategy.project_id as string),
      // Not filtered by status: a section being rewritten still holds its saved answers.
      supabase.from("brand_strategy_sections").select("section_id, content, status").eq("strategy_id", input.strategyId),
    ]);

    const written: Record<string, SectionContent> = {};
    const answers: ConfirmedAnswer[] = [];
    for (const r of rows ?? []) {
      const rowContent = r.content as SectionContent | null;
      if (!rowContent) continue;
      if (r.status === "done") written[r.section_id as string] = rowContent;
      const owner = SECTIONS.find((x) => x.id === r.section_id);
      for (const a of rowContent.answers ?? []) {
        answers.push({
          sectionId: r.section_id as string,
          sectionLabel: owner ? `${owner.number ? `${owner.number} ` : ""}${owner.title}` : String(r.section_id),
          question: a.question,
          answer: a.answer,
        });
      }
    }

    // Answers brought over from an earlier draft count as this draft's own.
    for (const c of (strategy.evidence as Evidence).carriedAnswers ?? []) {
      if (answers.some((a) => a.sectionId === c.sectionId && a.question === c.question)) continue;
      const owner = SECTIONS.find((x) => x.id === c.sectionId);
      answers.push({
        sectionId: c.sectionId,
        sectionLabel: owner ? `${owner.number ? `${owner.number} ` : ""}${owner.title}` : c.sectionId,
        question: c.question,
        answer: c.answer,
      });
    }

    const wasExcluded = (rows ?? []).find((r) => r.section_id === input.sectionId && (r.content as SectionContent | null)?.excluded);
    const content = await writeSection(createAnthropic(), section, {
      projectName: (project?.name as string) ?? "Brand strategy",
      context: (project?.context as string | null) ?? null,
      evidence: strategy.evidence as Evidence,
      docs,
      written,
      answers,
    });

    if (wasExcluded) content.excluded = true;
    const { error: saveError } = await supabase
      .from("brand_strategy_sections")
      .update({ status: "done", content, edited: false, error: null, updated_at: new Date().toISOString() })
      .match(key);
    if (saveError) throw new Error(saveError.message);
    return { ok: true, content };
  } catch (e) {
    const message = describeError(e);
    await supabase
      .from("brand_strategy_sections")
      .update({ status: "error", error: message, updated_at: new Date().toISOString() })
      .match(key);
    return { ok: false, error: message };
  }
}

function describeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "The Anthropic API key was rejected. Check it in .env.local.";
  if (e instanceof Anthropic.RateLimitError) return "Anthropic is rate limiting requests. Wait a minute and retry.";
  if (e instanceof Anthropic.BadRequestError) return `The request was rejected: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Anthropic. Check the connection and retry.";
  if (e instanceof Anthropic.APIError) return `Anthropic error ${e.status}: ${e.message}`;
  return e instanceof Error ? e.message : "Something went wrong writing this section.";
}

export async function saveSectionEdit(input: {
  strategyId: string;
  sectionId: string;
  content: SectionContent;
}): Promise<SectionResult> {
  await requireFacilitator();
  const c = input.content;
  const clean: SectionContent = {
    headline: String(c.headline ?? "").trim(),
    summary: String(c.summary ?? "").trim(),
    points: (c.points ?? []).map((p) => String(p).trim()).filter(Boolean),
    quotes: (c.quotes ?? []).map((q) => ({ text: String(q.text), source: String(q.source), role: q.role })),
    ourCall: String(c.ourCall ?? "").trim(),
    toConfirm: (c.toConfirm ?? []).map((p) => String(p).trim()).filter(Boolean),
    answers: (c.answers ?? []).map((a) => ({ question: String(a.question), answer: String(a.answer), applied: Boolean(a.applied) })),
    useOurCall: c.useOurCall ? true : undefined,
    excluded: c.excluded ? true : undefined,
    basedOn: String(c.basedOn ?? ""),
  };
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("brand_strategy_sections")
    .update({ content: clean, edited: true, status: "done", updated_at: new Date().toISOString() })
    .match({ strategy_id: input.strategyId, section_id: input.sectionId });
  if (error) return { ok: false, error: error.message };
  return { ok: true, content: clean };
}

// Answers one "to confirm" item: it leaves the list and is kept with the
// section, so the next write of any section can use it.
export async function saveAnswer(input: {
  strategyId: string;
  sectionId: string;
  question: string;
  answer: string | null; // null = not relevant
}): Promise<SectionResult> {
  await requireFacilitator();
  const answer = input.answer === null ? NOT_RELEVANT : input.answer.trim();
  if (!answer) return { ok: false, error: "Type an answer first." };

  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.sectionId };
  const { data: row, error } = await supabase.from("brand_strategy_sections").select("content").match(key).single();
  if (error || !row?.content) return { ok: false, error: error?.message ?? "Section not found" };

  const content = row.content as SectionContent;
  const answers: SectionAnswer[] = [...(content.answers ?? []), { question: input.question, answer, applied: false }];
  const next: SectionContent = { ...content, toConfirm: content.toConfirm.filter((t) => t !== input.question), answers };

  const { error: saveError } = await supabase
    .from("brand_strategy_sections")
    .update({ content: next, updated_at: new Date().toISOString() })
    .match(key);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, content: next };
}

const IMAGES_PER_CALL = 6;

// Looks at the next few undescribed images in a draft and saves what it sees.
// The draft page calls this until nothing is left, then writes the sections.
export async function describeDraftImages(strategyId: string): Promise<{ ok: boolean; remaining: number; error?: string }> {
  await requireFacilitator();
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, remaining: 0, error: "ANTHROPIC_API_KEY isn't set." };
  const supabase = createAdminClient();
  try {
    const { data, error } = await supabase.from("brand_strategies").select("evidence").eq("id", strategyId).single();
    if (error || !data) throw new Error(error?.message ?? "Draft not found");
    const evidence = data.evidence as Evidence;
    const todo = undescribedImages(evidence);
    if (todo.length === 0) return { ok: true, remaining: 0 };

    const notes = await describeImages(createAnthropic(), todo.slice(0, IMAGES_PER_CALL));
    const next: Evidence = { ...evidence, imageNotes: { ...(evidence.imageNotes ?? {}), ...notes } };
    const { error: saveError } = await supabase.from("brand_strategies").update({ evidence: next }).eq("id", strategyId);
    if (saveError) throw new Error(saveError.message);
    return { ok: true, remaining: undescribedImages(next).length };
  } catch (e) {
    return { ok: false, remaining: -1, error: describeError(e) };
  }
}


// Rewrites only the parts Chris selected, following his instruction.
export async function reviseSection(input: {
  strategyId: string;
  sectionId: string;
  parts: string[];
  instruction: string;
  retry?: boolean; // "try again": a fresh version, with or without further instruction
}): Promise<SectionResult> {
  await requireFacilitator();
  const RETRY = "Write a fresh alternative: the same meaning and facts, but noticeably different wording and structure from the current text.";
  const typed = input.instruction.trim();
  const instruction = input.retry ? (typed ? `${RETRY} Also: ${typed}` : RETRY) : typed;
  if (!instruction) return { ok: false, error: "Say what should change." };
  if (!input.parts.length) return { ok: false, error: "Select something to change first." };

  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.sectionId };
  try {
    const [{ data: row }, { data: strategy }] = await Promise.all([
      supabase.from("brand_strategy_sections").select("content").match(key).single(),
      supabase.from("brand_strategies").select("project_id").eq("id", input.strategyId).single(),
    ]);
    if (!row?.content || !strategy) return { ok: false, error: "Section not found" };
    const { data: project } = await supabase.from("brand_projects").select("name, context").eq("id", strategy.project_id).single();

    const content = await reviseParts(createAnthropic(), {
      projectName: (project?.name as string) ?? "Brand strategy",
      context: (project?.context as string | null) ?? null,
      content: row.content as SectionContent,
      parts: input.parts,
      instruction,
    });
    const { error } = await supabase
      .from("brand_strategy_sections")
      .update({ content, edited: true, status: "done", error: null, updated_at: new Date().toISOString() })
      .match(key);
    if (error) return { ok: false, error: error.message };
    return { ok: true, content };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}


// Picks which text a section uses as its headline in the final version: its
// current headline or its "Our call" line. Nothing is rewritten; Finalise
// only locks in what was chosen.
export async function chooseFinalText(input: { strategyId: string; sectionId: string; useOurCall: boolean }): Promise<SectionResult> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.sectionId };
  const { data: row, error } = await supabase.from("brand_strategy_sections").select("content").match(key).single();
  if (error || !row?.content) return { ok: false, error: error?.message ?? "Section not found" };
  const content = { ...(row.content as SectionContent), useOurCall: input.useOurCall };
  const { error: saveError } = await supabase.from("brand_strategy_sections").update({ content, updated_at: new Date().toISOString() }).match(key);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, content };
}

// Leaves a section out of the final strategy (or puts it back). The text is
// kept, so it can be restored at any time.
export async function setSectionExcluded(input: { strategyId: string; sectionId: string; excluded: boolean }): Promise<SectionResult> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.sectionId };
  const { data: row, error } = await supabase.from("brand_strategy_sections").select("content").match(key).single();
  if (error || !row?.content) return { ok: false, error: error?.message ?? "Write this section first." };
  const content = { ...(row.content as SectionContent), excluded: input.excluded ? true : undefined };
  const { error: saveError } = await supabase.from("brand_strategy_sections").update({ content, updated_at: new Date().toISOString() }).match(key);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, content };
}

// Locks one written section as it stands. No rewriting: the headline is the
// chosen one (headline or Our call), notes to the team are removed, and the
// draft is kept inside the section so the strategy can be reopened.
export async function finaliseSection(input: { strategyId: string; sectionId: string }): Promise<SectionResult> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.sectionId };
  const { data: row, error } = await supabase.from("brand_strategy_sections").select("content, status").match(key).single();
  if (error || !row?.content || row.status !== "done") return { ok: false, error: "Write this section first." };
  const current = row.content as SectionContent;
  if (current.preFinal) return { ok: true, content: current }; // already final

  const { preFinal: _previous, ...snapshot } = current;
  void _previous;
  const headline = current.useOurCall && current.ourCall.trim() ? current.ourCall.trim() : current.headline;
  const content: SectionContent = { ...current, headline, ourCall: "", toConfirm: [], useOurCall: undefined, preFinal: snapshot };
  const { error: saveError } = await supabase.from("brand_strategy_sections").update({ content, updated_at: new Date().toISOString() }).match(key);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, content };
}

// Marks the whole draft final, once every section has been finalised.
export async function markFinalised(strategyId: string): Promise<{ ok: boolean; error?: string; finalisedAt?: string }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: strategy, error } = await supabase.from("brand_strategies").select("evidence").eq("id", strategyId).single();
  if (error || !strategy) return { ok: false, error: error?.message ?? "Draft not found" };
  const finalisedAt = new Date().toISOString();
  const evidence = { ...(strategy.evidence as Evidence), finalisedAt };
  const { error: saveError } = await supabase.from("brand_strategies").update({ evidence }).eq("id", strategyId);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, finalisedAt };
}

// Puts every section back to the draft it was before finalising.
export async function reopenStrategy(strategyId: string): Promise<{ ok: boolean; error?: string; sections?: Record<string, SectionContent> }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: rows, error } = await supabase.from("brand_strategy_sections").select("section_id, content").eq("strategy_id", strategyId);
  if (error) return { ok: false, error: error.message };
  const restored: Record<string, SectionContent> = {};
  for (const r of rows ?? []) {
    const c = r.content as SectionContent | null;
    if (!c?.preFinal) continue;
    const back: SectionContent = { ...c.preFinal, answers: c.answers ?? c.preFinal.answers };
    const { error: e } = await supabase
      .from("brand_strategy_sections")
      .update({ content: back, updated_at: new Date().toISOString() })
      .match({ strategy_id: strategyId, section_id: r.section_id });
    if (e) return { ok: false, error: e.message };
    restored[r.section_id as string] = back;
  }
  const { data: strategy } = await supabase.from("brand_strategies").select("evidence").eq("id", strategyId).single();
  if (strategy) {
    // The client link keeps its address while the strategy is reopened (the page just
    // says it's being updated) so a link already sent doesn't break.
    const { finalisedAt: _gone, ...rest } = strategy.evidence as Evidence;
    void _gone;
    await supabase.from("brand_strategies").update({ evidence: rest }).eq("id", strategyId);
  }
  return { ok: true, sections: restored };
}


// Gives a finalised strategy a private link anyone can read, no login. The
// token is long and random; switching it off deletes it.
export async function createShareLink(strategyId: string): Promise<{ ok: boolean; token?: string; error?: string }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: strategy, error } = await supabase.from("brand_strategies").select("evidence").eq("id", strategyId).single();
  if (error || !strategy) return { ok: false, error: error?.message ?? "Draft not found" };
  const evidence = strategy.evidence as Evidence;
  if (!evidence.finalisedAt) return { ok: false, error: "Finalise the strategy before sharing it." };
  if (evidence.shareToken) return { ok: true, token: evidence.shareToken };
  const token = randomBytes(24).toString("base64url");
  const { error: saveError } = await supabase.from("brand_strategies").update({ evidence: { ...evidence, shareToken: token } }).eq("id", strategyId);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, token };
}

export async function revokeShareLink(strategyId: string): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: strategy, error } = await supabase.from("brand_strategies").select("evidence").eq("id", strategyId).single();
  if (error || !strategy) return { ok: false, error: error?.message ?? "Draft not found" };
  const { shareToken: _link, ...rest } = strategy.evidence as Evidence;
  void _link;
  const { error: saveError } = await supabase.from("brand_strategies").update({ evidence: rest }).eq("id", strategyId);
  return saveError ? { ok: false, error: saveError.message } : { ok: true };
}
