import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { undescribedImages, type Evidence } from "@/lib/brand/evidence";
import type { SectionContent } from "@/lib/brand/generate";
import { computeCoverage } from "@/lib/brand/sections";
import { deleteStrategy } from "../../../strategy-actions";
import { DeleteDraftButton } from "./delete-draft-button";
import { StrategyDraft, type DraftSection } from "./strategy-draft";
import { loadArchive, loadComments } from "@/lib/brand/comments";
import { PUBLISHED_ID, viewFromRows, type Published } from "@/lib/brand/view";
import { DecisionsEditor, type DecisionRow, type OverviewRow } from "./decisions-editor";
import { DECISIONS, OVERVIEW_ID, shortBrand, type DecisionContent, type OverviewContent } from "@/lib/brand/decisions";

export const dynamic = "force-dynamic";

export default async function StrategyPage({
  params,
}: {
  params: Promise<{ projectId: string; strategyId: string }>;
}) {
  const { projectId, strategyId } = await params;
  const supabase = createAdminClient();

  const { data: strategy } = await supabase
    .from("brand_strategies")
    .select("id, name, project_id, evidence, brand_projects(name)")
    .eq("id", strategyId)
    .maybeSingle();
  if (!strategy || strategy.project_id !== projectId) notFound();

  const [{ data: rows }, { data: docs }] = await Promise.all([
    supabase
      .from("brand_strategy_sections")
      .select("section_id, status, content, edited, error")
      .eq("strategy_id", strategyId),
    supabase.from("brand_documents").select("kind, word_count").eq("project_id", projectId),
  ]);

  const evidence = strategy.evidence as Evidence;
  const isDecisions = evidence.format === "decisions";
  const coverage = evidence.format === "decisions" ? [] : computeCoverage(evidence.items, {
    transcripts: (docs ?? []).filter((d) => d.kind === "transcript" && d.word_count).length,
    audits: (docs ?? []).filter((d) => d.kind === "audit" && d.word_count).length,
  });
  const byId = new Map((rows ?? []).map((r) => [r.section_id as string, r]));

  const sections: DraftSection[] = coverage.map(({ section, status, results }) => {
    const answered = results.flatMap((r) => r.matched.map((m) => m.respondents));
    const respondents = answered.length ? Math.max(...answered) : null;
    const row = byId.get(section.id);
    return {
      id: section.id,
      part: section.part,
      number: section.number,
      title: section.title,
      question: section.question,
      derived: Boolean(section.derived),
      coverage: status,
      respondents,
      status: (row?.status as DraftSection["status"]) ?? "pending",
      content: (row?.content as SectionContent | null) ?? null,
      edited: Boolean(row?.edited),
      error: (row?.error as string | null) ?? null,
    };
  });

  const projectName = (strategy as unknown as { brand_projects: { name: string } | null }).brand_projects?.name ?? "";

  const decisionRows: DecisionRow[] = DECISIONS.map((d) => {
    const row = byId.get(d.id);
    return {
      id: d.id,
      status: (row?.status as DecisionRow["status"]) ?? "pending",
      content: (row?.content as DecisionContent | null) ?? null,
      error: (row?.error as string | null) ?? null,
    };
  });
  const overviewRow = byId.get(OVERVIEW_ID);
  const overview: OverviewRow = {
    status: (overviewRow?.status as OverviewRow["status"]) ?? "pending",
    content: (overviewRow?.content as OverviewContent | null) ?? null,
    error: (overviewRow?.error as string | null) ?? null,
  };

  // A strategy finalised before published copies existed gets one now, before
  // anything can be edited, so the client keeps seeing exactly what was shared.
  let published = (byId.get(PUBLISHED_ID)?.content as Published | undefined) ?? null;
  if (isDecisions && !published && evidence.finalisedAt) {
    published = { view: viewFromRows(shortBrand(projectName), rows ?? []), at: evidence.finalisedAt };
    const { error } = await supabase.from("brand_strategy_sections").upsert({ strategy_id: strategyId, section_id: PUBLISHED_ID, status: "done", content: published }, { onConflict: "strategy_id,section_id" });
    // Without the copy, editing would show on the client's page straight away.
    if (error) throw new Error(error.message);
  }

  return (
    <main className="relative min-h-screen px-6 pb-24 pt-20 text-white sm:px-8">
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-8">
        <div className="flex flex-col gap-1 print:hidden">
          <Link href={`/facilitator/brand/${projectId}`} className="text-sm text-white/50 hover:text-white/75">
            &larr; {projectName}
          </Link>
          <div className="flex items-end justify-between gap-4">
            <h1 className="headline text-4xl">{strategy.name}</h1>
            <form action={deleteStrategy}>
              <input type="hidden" name="strategy_id" value={strategyId} />
              <input type="hidden" name="project_id" value={projectId} />
              <DeleteDraftButton />
            </form>
          </div>
          <p className="text-white/50">
            A draft written from the answers and documents as they were when it was started. Edit anything on the page, then publish it and share the link. The client only sees what you publish.
          </p>
        </div>
        {isDecisions ? (
          <DecisionsEditor
            strategyId={strategyId}
            brand={shortBrand(projectName)}
            rows={decisionRows}
            overview={overview}
            pendingImages={undescribedImages(evidence).length}
            published={published}
            shareToken={evidence.shareToken ?? null}
            comments={isDecisions ? await loadComments(supabase, strategyId) : null}
          archivedComments={isDecisions ? await loadArchive(supabase, strategyId) : []}
          look={evidence.look ?? "brandless"}
          />
        ) : (
          <StrategyDraft strategyId={strategyId} sections={sections} pendingImages={undescribedImages(evidence).length} finalisedAt={evidence.finalisedAt ?? null} shareToken={evidence.shareToken ?? null} />
        )}
      </div>
    </main>
  );
}

