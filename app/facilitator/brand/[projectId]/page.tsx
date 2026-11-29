import { ArrowIcon } from "@/components/discovery/arrow-icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { assembleEvidence } from "@/lib/brand/evidence";
import { PHASE_NAME, PHASE_ORDER } from "@/lib/brand/decisions";
import type { CoverageStatus } from "@/lib/brand/sections";
import { saveProjectSessions } from "../actions";
import { createStrategy, deleteStrategy, saveProjectContext } from "../strategy-actions";
import { DeleteDraftButton } from "./strategy/[strategyId]/delete-draft-button";
import { DeleteDocumentButton } from "./delete-document-button";
import { DeleteProjectButton } from "./delete-project-button";
import { DocumentUpload } from "./document-upload";
import { LogoForm } from "./logo-form";
import { findLogo } from "@/lib/brand/logo";
import { WebLinkForm } from "./web-link-form";
import { SubmitButton } from "@/components/submit-button";

// Reads live answers with the service-role key - never prerender.
export const dynamic = "force-dynamic";

interface DocumentRow {
  id: string;
  kind: "transcript" | "audit" | "other";
  label: string;
  file_name: string;
  size_bytes: number | null;
  mime_type: string | null;
  word_count: number | null;
  extracted_text: string | null;
  created_at: string;
}

const KIND_LABEL = { transcript: "Chat transcript", audit: "Brand audit", other: "Other" } as const;

const STATUS_STYLE: Record<CoverageStatus, { label: string; className: string }> = {
  good: { label: "Ready", className: "border-emerald-400/40 text-emerald-300" },
  thin: { label: "Thin", className: "border-amber-400/40 text-amber-300" },
  missing: { label: "No evidence", className: "border-red-400/40 text-red-300" },
  derived: { label: "", className: "" },
};

export default async function BrandProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const supabase = createAdminClient();

  const { data: project, error: projectError } = await supabase
    .from("brand_projects")
    .select("id, name, client_id, clients(name)")
    .eq("id", projectId)
    .maybeSingle();

  if (projectError) {
    return (
      <main className="relative min-h-screen px-8 pb-16 pt-20 text-white">
        <div className="mx-auto max-w-2xl">
          <h1 className="headline text-3xl">Database setup needed</h1>
          <p className="mt-3 text-white/70">
            The brand project tables don&apos;t exist yet. Run{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5">supabase/migrations/0015_brand_projects.sql</code> in
            the Supabase SQL editor, then reload.
          </p>
          <p className="mt-3 text-sm text-white/40">{projectError.message}</p>
        </div>
      </main>
    );
  }
  if (!project) notFound();

  const clientName = (project as unknown as { clients: { name: string } | null }).clients?.name ?? "";

  const [{ data: clientSessions }, { data: picked }, { data: docs }] = await Promise.all([
    supabase.from("sessions").select("id, name").eq("client_id", project.client_id).order("created_at"),
    supabase.from("brand_project_sessions").select("session_id").eq("project_id", projectId),
    supabase
      .from("brand_documents")
      .select("id, kind, label, file_name, size_bytes, mime_type, word_count, extracted_text, created_at")
      .eq("project_id", projectId)
      .order("created_at"),
  ]);

  // Added by migration 0016; until it's run these reads fail, which only
  // turns off the generate section rather than the whole page.
  const [contextRes, strategiesRes] = await Promise.all([
    supabase.from("brand_projects").select("context").eq("id", projectId).maybeSingle(),
    supabase.from("brand_strategies").select("id, name, created_at").eq("project_id", projectId).order("created_at", { ascending: false }),
  ]);
  const needsMigration16 = Boolean(contextRes.error || strategiesRes.error);
  const projectContext = (contextRes.data?.context as string | null) ?? "";
  const strategies = (strategiesRes.data ?? []) as { id: string; name: string; created_at: string }[];
  const hasApiKey = Boolean(process.env.ANTHROPIC_API_KEY);
  const hasLogo = Boolean(await findLogo(supabase, projectId));

  const pickedIds = new Set((picked ?? []).map((p) => p.session_id as string));
  const documents = (docs ?? []) as DocumentRow[];
  const evidence = await assembleEvidence(supabase, [...pickedIds]);
  const hasTranscript = documents.some((d) => d.kind === "transcript" && d.word_count);
  const hasAudit = documents.some((d) => d.kind === "audit" && d.word_count);
  // Per phase: how many answered exercises come from the pre-discovery and from live workshops.
  const phaseCoverage = PHASE_ORDER.map((phase) => {
    const items = evidence.items.filter((i) => i.phase === phase && i.respondents > 0);
    const pre = items.filter((i) => i.delivery !== "live").length;
    const live = items.filter((i) => i.delivery === "live").length;
    const status: CoverageStatus = pre > 0 && live > 0 ? "good" : pre + live > 0 ? "thin" : "missing";
    return { phase, pre, live, status };
  });

  return (
    <main className="relative min-h-screen px-8 pb-24 pt-20 text-white">
      <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-col gap-12">
        <div className="flex flex-col gap-1">
          <Link href={`/facilitator/clients/${project.client_id}`} className="text-sm text-white/50 hover:text-white/75">
            &larr; {clientName}
          </Link>
          <div className="flex items-end justify-between gap-4">
            <h1 className="headline text-4xl">{project.name}</h1>
            <DeleteProjectButton projectId={projectId} clientId={project.client_id} />
          </div>
          <p className="text-white/50">Brand strategy sources</p>
        </div>

        <Section title="1. Sessions">
          <p className="text-sm text-white/60">
            Tick every session whose answers should feed this strategy. Nothing is copied: answers stay in their
            sessions.
          </p>
          <form action={saveProjectSessions} className="flex flex-col gap-3">
            <input type="hidden" name="project_id" value={projectId} />
            <ul className="flex flex-col gap-2">
              {(clientSessions ?? []).map((s) => {
                const source = evidence.sources.find((x) => x.sessionId === s.id);
                return (
                  <li key={s.id as string}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl glass-still px-4 py-3 has-[:checked]:border-white/40">
                      <input
                        type="checkbox"
                        name="session_id"
                        value={s.id as string}
                        defaultChecked={pickedIds.has(s.id as string)}
                        className="size-4 accent-[#ff4d5e]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{s.name as string}</span>
                        {source && (
                          <span className="block text-sm text-white/50">
                            {source.discoveries
                              .map(
                                (d) =>
                                  `${d.name} (${d.delivery === "live" ? "live" : "remote"}): ${d.exerciseCount} exercises, ${d.respondents} ${d.respondents === 1 ? "person" : "people"} answered`
                              )
                              .join(" · ")}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div>
              <SubmitButton
                className="group rounded-xl glass-btn px-5 py-2.5 font-medium"
              ><span className="inline-flex items-center gap-3">Save sessions<ArrowIcon direction="right" /></span></SubmitButton>
            </div>
          </form>
        </Section>

        <Section title="2. Documents">
          <p className="text-sm text-white/60">
            Call transcripts, the brand audit and web links. The text is read when you add each one so you can check
            it came through; an uploaded file is kept too.
          </p>
          {documents.length > 0 && (
            <ul className="flex flex-col gap-2">
              {documents.map((d) => (
                <li key={d.id} className="rounded-xl glass-still px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{d.label}</p>
                      <p className="text-sm text-white/50">
                        {KIND_LABEL[d.kind]} ·{" "}
                        {d.mime_type === "link" ? (
                          <a href={d.file_name} target="_blank" rel="noreferrer" className="break-all underline hover:text-white/75">
                            {d.file_name}
                          </a>
                        ) : (
                          d.file_name
                        )}
                        {d.word_count != null ? ` · ${d.word_count.toLocaleString()} words` : " · no text read"}
                      </p>
                    </div>
                    <DeleteDocumentButton documentId={d.id} projectId={projectId} />
                  </div>
                  {d.extracted_text && (
                    <details className="mt-2 text-sm text-white/60">
                      <summary className="cursor-pointer text-white/50 hover:text-white/75">Preview the text</summary>
                      <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3">
                        {d.extracted_text.slice(0, 3000)}
                        {d.extracted_text.length > 3000 ? "…" : ""}
                      </p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          <DocumentUpload projectId={projectId} />
          <WebLinkForm projectId={projectId} />
        </Section>

        <Section title="3. Is there enough to write each decision?">
          <p className="text-sm text-white/60">
            The strategy is fourteen decisions under four phases. Ready means a phase has answers from both the
            pre-discovery and a live workshop. Thin means one of them. Check this before you start a draft.
          </p>
          <ul className="flex flex-col gap-2">
            {phaseCoverage.map(({ phase, pre, live, status }) => (
              <li key={phase} className="flex items-start justify-between gap-3 rounded-xl glass-still px-4 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{PHASE_NAME[phase]}</p>
                  <p className="mt-1 text-sm text-white/60">
                    {pre} pre-discovery {pre === 1 ? "answer" : "answers"} · {live} live workshop {live === 1 ? "answer" : "answers"}
                  </p>
                </div>
                <span className={`shrink-0 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status].className}`}>
                  {STATUS_STYLE[status].label}
                </span>
              </li>
            ))}
            <li className="rounded-xl glass-still px-4 py-3 text-sm text-white/60">
              Documents: {hasTranscript ? "chat transcripts added" : "no chat transcripts yet"} · {hasAudit ? "brand audit added" : "no brand audit yet"}
            </li>
          </ul>
        </Section>

        <Section title="4. About the client">
          <p className="text-sm text-white/60">
            Facts no answer carries, so the writer can use them and the strategy cites real figures:
            audience size, years running, who attends, results. Anything you write here is treated as true.
          </p>
          {needsMigration16 ? (
            <p className="text-sm text-amber-300/90">
              Run <code className="rounded bg-white/10 px-1.5 py-0.5">supabase/migrations/0016_brand_strategies.sql</code>{" "}
              in the Supabase SQL editor to turn this on.
            </p>
          ) : (
            <form action={saveProjectContext} className="flex flex-col gap-3">
              <input type="hidden" name="project_id" value={projectId} />
              <textarea
                name="context"
                rows={6}
                defaultValue={projectContext}
                placeholder="e.g. What the organisation does, how long it has been running, who its customers are, and any figures worth citing."
                className="w-full rounded-xl glass-field px-4 py-3 text-white placeholder:text-white/40 outline-none"
              />
              <div>
                <SubmitButton
                  className="rounded-xl glass px-5 py-2.5 font-medium text-white"
                >
                  Save
                </SubmitButton>
              </div>
            </form>
          )}
        </Section>

        <Section title="5. Client logo (optional)">
          <p className="text-sm text-white/60">
            Shown in the top bar of the client&apos;s strategy page, on the brandless and the branded version. Without one, the
            brandless page shows the brand&apos;s name and the branded page shows the Studio Ruffle mark. A white or light logo on a
            transparent background suits the dark page best (PNG, SVG, WebP or JPG, up to 3MB).
          </p>
          <LogoForm projectId={projectId} hasLogo={hasLogo} />
        </Section>

        <Section title="6. Generate">
          {!hasApiKey && (
            <p className="text-sm text-amber-300/90">
              No Anthropic API key found. Add <code className="rounded bg-white/10 px-1.5 py-0.5">ANTHROPIC_API_KEY</code> to
              .env.local and restart.
            </p>
          )}
          {strategies.length > 0 && (
            <ul className="flex flex-col gap-2">
              {strategies.map((st) => (
                <li key={st.id} className="flex items-center gap-3">
                  <Link
                    href={`/facilitator/brand/${projectId}/strategy/${st.id}`}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl glass px-4 py-3"
                  >
                    <span className="font-semibold">{st.name}</span>
                    <span className="text-sm text-white/50">
                      {new Date(st.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </Link>
                  <form action={deleteStrategy}>
                    <input type="hidden" name="strategy_id" value={st.id} />
                    <input type="hidden" name="project_id" value={projectId} />
                    <DeleteDraftButton />
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={createStrategy}>
            <input type="hidden" name="project_id" value={projectId} />
            <SubmitButton
              disabled={needsMigration16 || pickedIds.size === 0}
              className="group rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50"
            ><span className="inline-flex items-center gap-3">Start a new draft<ArrowIcon direction="right" /></span></SubmitButton>
            <p className="mt-2 text-sm text-white/50">
              Freezes the answers and documents as they are now, then you write the fourteen decisions on the next screen and edit them right on the page.
            </p>
          </form>
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="headline text-2xl">{title}</h2>
      {children}
    </section>
  );
}
