"use client";

import { useEffect, useRef, useState } from "react";
import { DecisionsView, type EditorApi, type ViewData } from "@/components/decisions/decisions-view";
import { DECISIONS, OVERVIEW_ID, type DecisionContent, type NeverItem, type OverviewContent } from "@/lib/brand/decisions";
import { buildView, sameView, type Published } from "@/lib/brand/view";
import { useComments } from "@/components/decisions/comments";
import type { StrategyComment } from "@/lib/brand/comments";
import { archiveResolved, deleteComment, listStrategyComments, replyToComment, resolveComments } from "../../../comment-actions";
import { SITE_URL } from "@/lib/site-config";
import type { PhaseId } from "@/lib/types";
import { createShareLink, describeDraftImages, revokeShareLink } from "../../../strategy-actions";
import { generateDecision, generateOverview, publishDecisions, saveDecision, saveOverview, setStrategyLook } from "../../../decision-actions";

type Status = "pending" | "generating" | "done" | "error";

export interface DecisionRow {
  id: string;
  status: Status;
  content: DecisionContent | null;
  error: string | null;
}

export interface OverviewRow {
  status: Status;
  content: OverviewContent | null;
  error: string | null;
}

const emptyOverview = (): OverviewContent => ({
  headline: "",
  phases: { north_star: "", who_you_are: "", what_you_believe: "", how_you_show_up: "" },
  never: [],
});

const CONCURRENCY = 3;

// The draft page for a decision-based strategy. The strategy itself is the
// real client page, editable where it sits; this adds the controls to write
// it, finalise it and share it.
export function DecisionsEditor({
  strategyId,
  brand,
  rows,
  overview: initialOverview,
  pendingImages,
  published: initialPublished,
  shareToken: initialShareToken,
  look: initialLook,
  comments: initialComments,
  archivedComments,
}: {
  strategyId: string;
  brand: string;
  rows: DecisionRow[];
  overview: OverviewRow;
  pendingImages: number;
  published: Published | null;
  shareToken: string | null;
  look: "branded" | "brandless";
  comments: StrategyComment[] | null;
  archivedComments: StrategyComment[];
}) {
  const comments = useComments(
    initialComments,
    {
      list: () => listStrategyComments(strategyId),
      add: (target, body) => replyToComment({ strategyId, target, body }),
      resolve: (ids, resolved) => resolveComments({ strategyId, ids, resolved }),
      remove: (id) => deleteComment({ strategyId, id }),
      archive: () => archiveResolved(strategyId),
    },
    true,
    archivedComments
  );
  const [decisions, setDecisions] = useState<Record<string, DecisionRow>>(() => Object.fromEntries(rows.map((r) => [r.id, r])));
  const [overview, setOverview] = useState<OverviewRow>(initialOverview);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [published, setPublished] = useState<Published | null>(initialPublished);
  const [publishing, setPublishing] = useState(false);
  // Saves still on their way, which Publish waits for.
  const saving = useRef(new Set<Promise<unknown>>());
  const [shareToken, setShareToken] = useState<string | null>(initialShareToken);
  const [copied, setCopied] = useState(false);
  const [look, setLook] = useState<"branded" | "brandless">(initialLook);
  const [savingLook, setSavingLook] = useState(false);

  // The latest state, readable from handlers that fire after a re-render (a
  // field's blur runs right after its last keystroke).
  const latest = useRef({ decisions, overview });
  useEffect(() => {
    latest.current = { decisions, overview };
  });

  const running = busy.size > 0 || progress !== null;
  const written = DECISIONS.filter((d) => decisions[d.id]?.content).length;
  const allWritten = written === DECISIONS.length && overview.content !== null;

  const setBusyFor = (id: string, on: boolean) =>
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function writeOne(id: string, instruction?: string): Promise<boolean> {
    setBusyFor(id, true);
    setDecisions((p) => ({ ...p, [id]: { ...p[id], status: "generating", error: null } }));
    const result = await generateDecision({ strategyId, slotId: id, instruction });
    setBusyFor(id, false);
    if (result.ok && result.content) {
      setDecisions((p) => ({ ...p, [id]: { id, status: "done", content: result.content!, error: null } }));
      return true;
    }
    setDecisions((p) => ({ ...p, [id]: { ...p[id], status: "error", error: result.error ?? "Couldn't write this." } }));
    setError(result.error ?? "Couldn't write this.");
    return false;
  }

  async function writeTop(): Promise<boolean> {
    setBusyFor(OVERVIEW_ID, true);
    const result = await generateOverview(strategyId);
    setBusyFor(OVERVIEW_ID, false);
    if (result.ok && result.content) {
      setOverview({ status: "done", content: result.content, error: null });
      return true;
    }
    setOverview((o) => ({ ...o, status: "error", error: result.error ?? "Couldn't write this." }));
    setError(result.error ?? "Couldn't write this.");
    return false;
  }

  // Writes every decision that has no wording yet (or all of them), then the
  // headline and summaries. The first runs alone so the transcripts are cached
  // before the rest read them.
  async function writeAll(everything: boolean) {
    setError(null);
    try {
      let left = pendingImages;
      while (left > 0) {
        setProgress(`Looking at the images (${left} left)`);
        const r = await describeDraftImages(strategyId);
        if (!r.ok) throw new Error(r.error ?? "Couldn't read the images.");
        if (r.remaining >= left) break;
        left = r.remaining;
      }
      const todo = DECISIONS.filter((d) => everything || !latest.current.decisions[d.id]?.content).map((d) => d.id);
      let done = 0;
      const total = todo.length;
      const tick = () => setProgress(`Writing decisions (${done} of ${total})`);
      tick();
      if (todo.length) {
        const [first, ...rest] = todo;
        if (!(await writeOne(first))) throw new Error("Stopped: the first decision didn't write.");
        done++;
        tick();
        const queue = [...rest];
        await Promise.all(
          Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
            while (queue.length) {
              const id = queue.shift()!;
              await writeOne(id);
              done++;
              tick();
            }
          })
        );
      }
      setProgress("Writing the headline and summaries");
      await writeTop();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setProgress(null);
    }
  }

  async function commit(id: string) {
    const work = save(id);
    saving.current.add(work);
    await work.finally(() => saving.current.delete(work));
  }

  async function save(id: string) {
    if (id === OVERVIEW_ID) {
      const content = latest.current.overview.content;
      if (!content) return;
      const r = await saveOverview({ strategyId, content });
      if (r.ok) setSavedAt(Date.now());
      else setError(r.error ?? "Couldn't save.");
      return;
    }
    const content = latest.current.decisions[id]?.content;
    if (!content) return;
    const r = await saveDecision({ strategyId, slotId: id, content });
    if (r.ok) setSavedAt(Date.now());
    else setError(r.error ?? "Couldn't save.");
  }

  const patchOverview = (fn: (c: OverviewContent) => OverviewContent) =>
    setOverview((o) => ({ ...o, status: "done", content: fn(o.content ?? emptyOverview()) }));

  const editor: EditorApi = {
    busy,
    onHeadline: (text) => patchOverview((c) => ({ ...c, headline: text })),
    onText: (key, value) => patchOverview((c) => ({ ...c, text: { ...c.text, [key]: value } })),
    onSummary: (phase: PhaseId, text) => patchOverview((c) => ({ ...c, phases: { ...c.phases, [phase]: text } })),
    onNever: (i, patch: Partial<NeverItem>) => patchOverview((c) => ({ ...c, never: c.never.map((n, k) => (k === i ? { ...n, ...patch } : n)) })),
    onNeverAdd: () => patchOverview((c) => ({ ...c, never: [...c.never, { title: "", reason: "" }] })),
    onNeverRemove: (i) => {
      patchOverview((c) => ({ ...c, never: c.never.filter((_, k) => k !== i) }));
      // The state update lands before the next tick, so save what is left.
      setTimeout(() => void commit(OVERVIEW_ID), 0);
    },
    onDecision: (id, patch) =>
      setDecisions((p) => ({ ...p, [id]: { ...p[id], content: { ...(p[id].content as DecisionContent), ...patch } } })),
    onQuote: (id, text) =>
      setDecisions((p) => {
        const c = p[id].content as DecisionContent;
        return { ...p, [id]: { ...p[id], content: { ...c, quote: text ? { text, source: c.quote?.source ?? "From Discovery Conversation" } : undefined } } };
      }),
    onRewrite: (id, instruction) => void writeOne(id, instruction),
    onCommit: (id) => void commit(id),
  };

  const written_ = (id: string) => decisions[id]?.content;
  const draft = buildView(brand, written_, overview.content, true);
  const view: ViewData = {
    ...draft,
    phases: draft.phases.map((p) => ({ ...p, decisions: p.decisions.map((d) => ({ ...d, status: decisions[d.id]?.status, error: decisions[d.id]?.error })) })),
  };
  // What publishing now would show the client, set against what they see.
  const changed = published !== null && !sameView(buildView(brand, written_, overview.content), published.view);

  async function publish() {
    setError(null);
    setPublishing(true);
    try {
      // Let the field just left finish saving, so it is part of what is published.
      await new Promise((r) => setTimeout(r, 0));
      await Promise.all(saving.current);
      const r = await publishDecisions(strategyId);
      if (r.ok && r.published) setPublished(r.published);
      else setError(r.error ?? "Couldn't publish.");
    } catch {
      setError("Couldn't publish. Check your connection and try again.");
    }
    setPublishing(false);
  }

  async function turnOnShare() {
    setError(null);
    const r = await createShareLink(strategyId);
    if (r.ok && r.token) setShareToken(r.token);
    else setError(r.error ?? "Couldn't make the link.");
  }

  async function turnOffShare() {
    if (!confirm("Turn off the link? Anyone who has it will see a page not found message. You can make a new one afterwards.")) return;
    const r = await revokeShareLink(strategyId);
    if (r.ok) setShareToken(null);
    else setError(r.error ?? "Couldn't turn it off.");
  }

  async function chooseLook(next: "branded" | "brandless") {
    if (next === look || savingLook) return;
    const previous = look;
    setLook(next);
    setSavingLook(true);
    setError(null);
    const r = await setStrategyLook({ strategyId, look: next });
    setSavingLook(false);
    if (!r.ok) {
      setLook(previous);
      setError(r.error ?? "Couldn't change the look.");
    }
  }

  const shareUrl = shareToken ? `${SITE_URL}/s/${shareToken}` : "";
  async function copyShare() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Couldn't copy. Select the link and copy it by hand.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {written === 0 && (
          <button type="button" onClick={() => writeAll(false)} disabled={running} className="rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50">
            {progress ?? "Write the strategy"}
          </button>
        )}
        {written > 0 && written < DECISIONS.length && (
          <button type="button" onClick={() => writeAll(false)} disabled={running} className="rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50">
            {progress ?? `Write the missing decisions (${DECISIONS.length - written})`}
          </button>
        )}
        {written === DECISIONS.length && (
          <>
            <button type="button" onClick={() => void writeTop()} disabled={running} className="rounded-xl glass px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              {busy.has(OVERVIEW_ID) ? "Writing…" : "Rewrite headline and summaries"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm("Rewrite every decision from the evidence? Your edits to them will be replaced.")) void writeAll(true);
              }}
              disabled={running}
              className="rounded-xl glass px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {progress ?? "Rewrite everything"}
            </button>
          </>
        )}
        {allWritten && (!published || changed) && (
          <button type="button" onClick={publish} disabled={running || publishing} className="rounded-xl border border-brand px-5 py-2.5 font-semibold text-white transition hover:bg-brand/20 disabled:opacity-50">
            {publishing ? "Publishing…" : published ? "Publish updates" : "Publish strategy"}
          </button>
        )}
        {progress && written > 0 && <span className="text-sm text-white/60">{progress}</span>}
        {savedAt && !running && <span className="text-sm text-white/40">Saved</span>}
        {published && (
          <span className={`rounded-lg px-3 py-1 text-sm font-medium ${changed ? "bg-amber-300/20 text-amber-100" : "bg-emerald-400/20 text-emerald-200"}`}>
            {changed ? "Client still sees the last published version" : "Client sees this version"}
          </span>
        )}
        {published &&
          (shareToken ? (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className="w-64 rounded-lg glass-field px-3 py-2 text-white/80" />
              <button type="button" onClick={copyShare} className="rounded-xl glass px-3 py-2 font-medium text-white">
                {copied ? "Copied" : "Copy link"}
              </button>
              <a href={shareUrl} target="_blank" rel="noreferrer" className="rounded-xl glass px-3 py-2 font-medium text-white">
                Open page
              </a>
              <button type="button" onClick={turnOffShare} className="text-white/50 underline hover:text-white">
                Turn off link
              </button>
            </span>
          ) : (
            <button type="button" onClick={turnOnShare} className="rounded-xl glass-btn px-4 py-2 font-medium">
              Create client link
            </button>
          ))}
        {error && <span className="text-sm text-red-300">{error}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        <span className="text-sm text-white/60">Client page look</span>
        <div role="group" aria-label="Client page look" className="flex shrink-0 items-center rounded-xl border border-white/15 p-0.5">
          {(
            [
              ["brandless", "Brandless"],
              ["branded", "Branded"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => void chooseLook(value)}
              disabled={savingLook}
              aria-pressed={look === value}
              className={`rounded-lg px-3.5 py-1 text-sm font-medium transition disabled:opacity-60 ${look === value ? "bg-brand text-ink" : "text-white/60 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-sm text-white/45">
          {look === "branded" ? "The Studio Ruffle red look." : "Plain black and white, no branding."}
        </span>
        {shareToken && (
          <span className="flex items-center gap-3 text-sm">
            <a href={`${shareUrl}?look=plain`} target="_blank" rel="noreferrer" className="text-white/60 underline hover:text-white">
              Preview brandless
            </a>
            <a href={`${shareUrl}?look=discovery`} target="_blank" rel="noreferrer" className="text-white/60 underline hover:text-white">
              Preview branded
            </a>
          </span>
        )}
      </div>

      {written === 0 && !running && (
        <p className="max-w-2xl text-white/60">
          Writes fourteen decisions under the four phases, plus the headline, a summary per phase and a Never do list, from the answers and documents in this draft. Then edit anything right on the page.
        </p>
      )}

      {initialComments === null && <p className="text-sm text-white/45 print:hidden">Client comments are off until migration 0017 has been run in Supabase.</p>}

      <div className="overflow-hidden rounded-2xl border border-white/10">
        <DecisionsView data={view} comments={comments} editor={editor} look={look === "branded" ? "discovery" : "plain"} />
      </div>
    </div>
  );
}
