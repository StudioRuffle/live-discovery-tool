"use server";

import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnthropic } from "@/lib/brand/anthropic-client";
import type { Evidence } from "@/lib/brand/evidence";
import type { GenerationDoc } from "@/lib/brand/generate";
import { DECISIONS, OVERVIEW_ID, shortBrand, type DecisionContent, type OverviewContent } from "@/lib/brand/decisions";
import { writeDecision, writeOverview } from "@/lib/brand/generate-decisions";
import { PUBLISHED_ID, isTextKey, viewFromRows, type Published } from "@/lib/brand/view";
import { requireFacilitator } from "../actions";

// Server actions for the decision-based strategy. The draft page calls
// generateDecision once per decision so each is a short request of its own,
// then generateOverview, then the facilitator edits on the page and saves.

const BUCKET = "brand-documents";
const MAX_NATIVE_PDF_BYTES = 20 * 1024 * 1024;

type Supabase = ReturnType<typeof createAdminClient>;

async function loadDocs(supabase: Supabase, projectId: string): Promise<GenerationDoc[]> {
  const { data, error } = await supabase
    .from("brand_documents")
    .select("id, kind, label, extracted_text, file_name, storage_path, size_bytes")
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

function describeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "The Anthropic API key was rejected. Check it in .env.local.";
  if (e instanceof Anthropic.RateLimitError) return "Anthropic is rate limiting requests. Wait a minute and retry.";
  if (e instanceof Anthropic.BadRequestError) return `The request was rejected: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Anthropic. Check the connection and retry.";
  if (e instanceof Anthropic.APIError) return `Anthropic error ${e.status}: ${e.message}`;
  return e instanceof Error ? e.message : "Something went wrong writing this decision.";
}

async function loadInput(supabase: Supabase, strategyId: string) {
  const { data: strategy, error } = await supabase.from("brand_strategies").select("id, project_id, evidence").eq("id", strategyId).single();
  if (error || !strategy) throw new Error(error?.message ?? "Draft not found");
  const [{ data: project }, docs] = await Promise.all([
    supabase.from("brand_projects").select("name, context").eq("id", strategy.project_id).single(),
    loadDocs(supabase, strategy.project_id as string),
  ]);
  return {
    strategy,
    input: {
      projectName: shortBrand((project?.name as string) ?? "Brand strategy"),
      context: (project?.context as string | null) ?? null,
      evidence: strategy.evidence as Evidence,
      docs,
      written: {},
      answers: [],
    },
  };
}

export interface DecisionResult {
  ok: boolean;
  error?: string;
  content?: DecisionContent;
}

export interface OverviewResult {
  ok: boolean;
  error?: string;
  content?: OverviewContent;
}

function checkKey(): string | null {
  return process.env.ANTHROPIC_API_KEY ? null : "ANTHROPIC_API_KEY isn't set. Add it to .env.local (and to Netlify) and restart.";
}

// Writes one decision, or rewrites it. With an instruction it keeps the
// current wording where the instruction doesn't reach.
export async function generateDecision(input: { strategyId: string; slotId: string; instruction?: string }): Promise<DecisionResult> {
  await requireFacilitator();
  const slot = DECISIONS.find((d) => d.id === input.slotId);
  if (!slot) return { ok: false, error: "Unknown decision" };
  const keyError = checkKey();
  if (keyError) return { ok: false, error: keyError };

  const supabase = createAdminClient();
  const key = { strategy_id: input.strategyId, section_id: input.slotId };
  try {
    await supabase.from("brand_strategy_sections").update({ status: "generating", error: null, updated_at: new Date().toISOString() }).match(key);
    const { input: gen } = await loadInput(supabase, input.strategyId);

    const { data: row } = await supabase.from("brand_strategy_sections").select("content").match(key).maybeSingle();
    const current = (row?.content as DecisionContent | null) ?? undefined;
    const instruction = input.instruction?.trim() || undefined;

    const written = await writeDecision(createAnthropic(), slot, gen, { instruction, current: instruction ? current : undefined });
    const content: DecisionContent = current?.excluded ? { ...written, excluded: true } : written;
    const { error } = await supabase
      .from("brand_strategy_sections")
      .update({ status: "done", content, edited: Boolean(instruction), error: null, updated_at: new Date().toISOString() })
      .match(key);
    if (error) throw new Error(error.message);
    return { ok: true, content };
  } catch (e) {
    const message = describeError(e);
    await supabase.from("brand_strategy_sections").update({ status: "error", error: message, updated_at: new Date().toISOString() }).match(key);
    return { ok: false, error: message };
  }
}

// Writes the headline, the four phase summaries and the Never do list from the
// decisions as they stand now.
export async function generateOverview(strategyId: string): Promise<OverviewResult> {
  await requireFacilitator();
  const keyError = checkKey();
  if (keyError) return { ok: false, error: keyError };

  const supabase = createAdminClient();
  const key = { strategy_id: strategyId, section_id: OVERVIEW_ID };
  try {
    await supabase.from("brand_strategy_sections").update({ status: "generating", error: null, updated_at: new Date().toISOString() }).match(key);
    const { input: gen } = await loadInput(supabase, strategyId);

    const { data: rows } = await supabase.from("brand_strategy_sections").select("section_id, content, status").eq("strategy_id", strategyId);
    const decisions: Record<string, DecisionContent> = {};
    for (const r of rows ?? []) {
      if (DECISIONS.some((d) => d.id === r.section_id) && r.status === "done" && r.content) decisions[r.section_id as string] = r.content as DecisionContent;
    }
    if (Object.keys(decisions).length === 0) throw new Error("Write the decisions first.");

    const written = await writeOverview(createAnthropic(), gen, decisions);
    // Rewriting the headline and summaries leaves the page wording set by hand.
    const before = (rows ?? []).find((r) => r.section_id === OVERVIEW_ID)?.content as OverviewContent | null | undefined;
    const content: OverviewContent = { ...written, text: before?.text };
    const { error } = await supabase
      .from("brand_strategy_sections")
      .update({ status: "done", content, edited: false, error: null, updated_at: new Date().toISOString() })
      .match(key);
    if (error) throw new Error(error.message);
    return { ok: true, content };
  } catch (e) {
    const message = describeError(e);
    await supabase.from("brand_strategy_sections").update({ status: "error", error: message, updated_at: new Date().toISOString() }).match(key);
    return { ok: false, error: message };
  }
}

const clean = (s: unknown) => String(s ?? "").trim();

export async function saveDecision(input: { strategyId: string; slotId: string; content: DecisionContent }): Promise<DecisionResult> {
  await requireFacilitator();
  if (!DECISIONS.some((d) => d.id === input.slotId)) return { ok: false, error: "Unknown decision" };
  const c = input.content;
  const content: DecisionContent = {
    call: clean(c.call),
    rule: clean(c.rule),
    proof: clean(c.proof),
    quote: c.quote && clean(c.quote.text) ? { text: clean(c.quote.text), source: clean(c.quote.source) } : undefined,
    excluded: c.excluded ? true : undefined,
  };
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("brand_strategy_sections")
    .update({ content, edited: true, status: "done", error: null, updated_at: new Date().toISOString() })
    .match({ strategy_id: input.strategyId, section_id: input.slotId });
  if (error) return { ok: false, error: error.message };
  return { ok: true, content };
}

export async function saveOverview(input: { strategyId: string; content: OverviewContent }): Promise<OverviewResult> {
  await requireFacilitator();
  const c = input.content;
  const content: OverviewContent = {
    headline: clean(c.headline),
    phases: {
      north_star: clean(c.phases?.north_star),
      who_you_are: clean(c.phases?.who_you_are),
      what_you_believe: clean(c.phases?.what_you_believe),
      how_you_show_up: clean(c.phases?.how_you_show_up),
    },
    never: (c.never ?? []).map((n) => ({ title: clean(n.title), reason: clean(n.reason) })).filter((n) => n.title),
    text: Object.fromEntries(Object.entries(c.text ?? {}).filter(([key]) => isTextKey(key)).map(([key, value]) => [key, clean(value).slice(0, 600)])),
  };
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("brand_strategy_sections")
    .update({ content, edited: true, status: "done", error: null, updated_at: new Date().toISOString() })
    .match({ strategy_id: input.strategyId, section_id: OVERVIEW_ID });
  if (error) return { ok: false, error: error.message };
  return { ok: true, content };
}

// Copies the draft as it stands into the version the client sees. Editing
// carries on afterwards; the client's page only changes on the next publish.
export async function publishDecisions(strategyId: string): Promise<{ ok: boolean; error?: string; published?: Published }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  const { data: strategy, error } = await supabase.from("brand_strategies").select("evidence, brand_projects(name)").eq("id", strategyId).single();
  if (error || !strategy) return { ok: false, error: error?.message ?? "Draft not found" };
  const { data: rows } = await supabase.from("brand_strategy_sections").select("section_id, status, content").eq("strategy_id", strategyId);
  const done = new Set((rows ?? []).filter((r) => r.status === "done").map((r) => r.section_id as string));
  if (!done.has(OVERVIEW_ID) || DECISIONS.some((d) => !done.has(d.id))) return { ok: false, error: "Write every decision and the overview first." };

  const name = (strategy as unknown as { brand_projects: { name: string } | null }).brand_projects?.name ?? "Brand strategy";
  const published: Published = { view: viewFromRows(shortBrand(name), rows ?? []), at: new Date().toISOString() };
  const { error: copyError } = await supabase
    .from("brand_strategy_sections")
    .upsert({ strategy_id: strategyId, section_id: PUBLISHED_ID, status: "done", content: published, updated_at: published.at }, { onConflict: "strategy_id,section_id" });
  if (copyError) return { ok: false, error: copyError.message };
  const { error: saveError } = await supabase.from("brand_strategies").update({ evidence: { ...(strategy.evidence as Evidence), finalisedAt: published.at } }).eq("id", strategyId);
  if (saveError) return { ok: false, error: saveError.message };
  return { ok: true, published };
}

// Chooses how the client page looks: brandless (plain black and white) or
// branded (the Studio Ruffle red look). It can be changed at any time, even
// after the strategy is finalised and shared; the link stays the same.
export async function setStrategyLook(input: { strategyId: string; look: "branded" | "brandless" }): Promise<{ ok: boolean; error?: string; look?: "branded" | "brandless" }> {
  await requireFacilitator();
  if (input.look !== "branded" && input.look !== "brandless") return { ok: false, error: "Unknown look" };
  const supabase = createAdminClient();
  const { data: strategy, error } = await supabase.from("brand_strategies").select("evidence").eq("id", input.strategyId).single();
  if (error || !strategy) return { ok: false, error: error?.message ?? "Draft not found" };
  const { error: saveError } = await supabase
    .from("brand_strategies")
    .update({ evidence: { ...(strategy.evidence as Evidence), look: input.look } })
    .eq("id", input.strategyId);
  return saveError ? { ok: false, error: saveError.message } : { ok: true, look: input.look };
}
