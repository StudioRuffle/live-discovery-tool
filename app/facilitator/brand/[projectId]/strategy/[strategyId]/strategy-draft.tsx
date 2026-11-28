"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useEffect, useMemo, useRef, useState } from "react";
import { NOT_RELEVANT, type SectionContent } from "@/lib/brand/generate";
import type { CoverageStatus } from "@/lib/brand/sections";
import { PHASES } from "@/lib/phases";
import { SITE_URL } from "@/lib/site-config";
import { chooseFinalText, createShareLink, describeDraftImages, finaliseSection, generateSection, markFinalised, reopenStrategy, revokeShareLink, reviseSection, saveAnswer, saveSectionEdit, setSectionExcluded } from "../../../strategy-actions";

export interface DraftSection {
  id: string;
  part: string;
  number: string;
  title: string;
  question: string;
  derived: boolean;
  coverage: CoverageStatus;
  respondents: number | null;
  status: "pending" | "generating" | "done" | "error";
  content: SectionContent | null;
  edited: boolean;
  error: string | null;
}

const OVERVIEW_ID = "one_page";
const PHASE_LINES = [
  { key: "north_star", label: "North Star" },
  { key: "who_you_are", label: "Who You Are" },
  { key: "what_you_believe", label: "What You Believe" },
  { key: "how_you_show_up", label: "How You Show Up" },
] as const;

// How many sections are written at once. The first one runs alone so the
// shared transcripts are cached before the rest read them.
const CONCURRENCY = 3;

const STATUS_CHIP: Record<CoverageStatus, { label: string; className: string } | null> = {
  good: { label: "Ready", className: "text-emerald-300" },
  thin: { label: "Thin", className: "text-amber-300" },
  missing: { label: "No evidence", className: "text-red-300" },
  derived: null,
};

const DOT: Record<CoverageStatus, string> = {
  good: "bg-emerald-400",
  thin: "bg-amber-400",
  missing: "bg-red-400",
  derived: "bg-white/30",
};

// The overview stores its four phase conclusions as "North Star: ..." lines
// so it stays a plain, editable list.
function parseOverview(points: string[]) {
  const phases: Record<string, string> = {};
  for (const point of points) {
    const phase = PHASE_LINES.find((p) => new RegExp(`^${p.label}\\s*:`, "i").test(point));
    if (phase) phases[phase.key] = point.replace(/^[^:]*:\s*/, "");
  }
  return { phases };
}

function phaseDot(items: DraftSection[]): CoverageStatus {
  const live = items.filter((s) => !s.derived);
  if (live.some((s) => s.coverage === "missing")) return "missing";
  if (live.some((s) => s.coverage === "thin")) return "thin";
  return "good";
}

export function StrategyDraft({ strategyId, sections: initial, pendingImages, finalisedAt: initialFinalisedAt, shareToken: initialShareToken }: { strategyId: string; sections: DraftSection[]; pendingImages: number; finalisedAt: string | null; shareToken: string | null }) {
  const [sections, setSections] = useState<DraftSection[]>(
    // A section left "generating" by a closed tab is really unfinished.
    initial.map((s) => (s.status === "generating" ? { ...s, status: "pending" } : s))
  );
  const [running, setRunning] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const [finalisedAt, setFinalisedAt] = useState<string | null>(initialFinalisedAt);
  const [finalising, setFinalising] = useState<string | null>(null); // progress text while finalising
  const [finaliseError, setFinaliseError] = useState<string | null>(null);
  const locked = finalisedAt !== null;
  const [shareToken, setShareToken] = useState<string | null>(initialShareToken);
  const [sharing, setSharing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const shareUrl = shareToken ? `${SITE_URL}/s/${shareToken}` : "";

  async function turnOnShare() {
    setSharing(true);
    setFinaliseError(null);
    const result = await createShareLink(strategyId);
    setSharing(false);
    if (result.ok && result.token) setShareToken(result.token);
    else setFinaliseError(result.error ?? "Couldn't make the link.");
  }

  async function turnOffShare() {
    if (!confirm("Turn off the link? Anyone who has it will see a page not found message. You can make a new one afterwards.")) return;
    setSharing(true);
    const result = await revokeShareLink(strategyId);
    setSharing(false);
    if (result.ok) setShareToken(null);
    else setFinaliseError(result.error ?? "Couldn't turn it off.");
  }

  async function copyShare() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1500);
    } catch {
      setFinaliseError("Couldn't copy. Select the link and copy it by hand.");
    }
  }
  const [copied, setCopied] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null); // "sectionId|question" being answered
  const [answerText, setAnswerText] = useState("");
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [imagesLeft, setImagesLeft] = useState(pendingImages);
  const [imageError, setImageError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // parts of the strategy on a page chosen for a change
  const [changeText, setChangeText] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({}); // typed-over text for each selected part
  const [changing, setChanging] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);

  const patch = (id: string, change: Partial<DraftSection>) =>
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...change } : s)));

  // The text of one part as the person sees it (phase lines without their label).
  const partText = (c: SectionContent, part: string) =>
    part === "headline" ? c.headline : part === "summary" ? c.summary : part === "ourCall" ? c.ourCall : (c.points[Number(part.slice(6))] ?? "").replace(/^[^:]{2,30}:\s*/, "");
  const partLabel = (c: SectionContent, part: string) =>
    part === "headline" ? "Headline" : part === "summary" ? "Paragraph" : part === "ourCall" ? "Our call" : (/^([^:]{2,30}):/.exec(c.points[Number(part.slice(6))] ?? "")?.[1] ?? "Phase line");

  const togglePart = (part: string) => {
    if (picked.includes(part)) {
      setPicked((prev) => prev.filter((p) => p !== part));
      setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== part)));
    } else if (overview.content) {
      setPicked((prev) => [...prev, part]);
      setEdits((prev) => ({ ...prev, [part]: partText(overview.content!, part) }));
    }
  };

  const clearSelection = () => {
    setPicked([]);
    setEdits({});
    setChangeText("");
    setChangeError(null);
  };

  // Asks the writer for a change (with an instruction) or a fresh version (retry).
  async function applyChange(retry: boolean) {
    setChanging(true);
    setChangeError(null);
    const result = await reviseSection({ strategyId, sectionId: OVERVIEW_ID, parts: picked, instruction: changeText, retry });
    setChanging(false);
    if (result.ok && result.content) {
      patch(OVERVIEW_ID, { content: result.content, edited: true, status: "done", error: null });
      clearSelection();
    } else setChangeError(result.error ?? "Couldn't make that change.");
  }

  // Saves the person's own wording for the selected parts.
  async function saveTyped() {
    const c = overview.content;
    if (!c) return;
    setChanging(true);
    setChangeError(null);
    const next: SectionContent = { ...c, points: [...c.points] };
    for (const part of picked) {
      const value = (edits[part] ?? "").trim();
      if (!value) continue;
      if (part === "headline") next.headline = value;
      else if (part === "summary") next.summary = value;
      else if (part === "ourCall") next.ourCall = value;
      else {
        const i = Number(part.slice(6));
        const label = /^([^:]{2,30}):/.exec(c.points[i] ?? "")?.[0];
        next.points[i] = label ? `${label} ${value}` : value;
      }
    }
    const result = await saveSectionEdit({ strategyId, sectionId: OVERVIEW_ID, content: next });
    setChanging(false);
    if (result.ok && result.content) {
      patch(OVERVIEW_ID, { content: result.content, edited: true, status: "done", error: null });
      clearSelection();
    } else setChangeError(result.error ?? "Couldn't save that.");
  }

  async function finaliseAll() {
    const unconfirmed = sections.reduce((n, s) => n + (s.content && !s.content.excluded ? s.content.toConfirm.length : 0), 0);
    const lead = "Finalise locks the strategy exactly as it is now, using the headline or Our call you chose for each section. Nothing is rewritten, and the notes to the team are removed.";
    const message = unconfirmed
      ? `${lead}\n\n${unconfirmed} things are still marked to confirm. Those notes won't appear in the final version.\n\nFinalise anyway? Your draft is kept and you can reopen it at any time.`
      : `${lead}\n\nYour draft is kept and you can reopen it at any time.`;
    if (!confirm(message)) return;
    setFinaliseError(null);
    setRunning(true);
    try {
      const mains = sections.filter((s) => !s.derived && s.id !== "rules" && s.id !== OVERVIEW_ID);
      const order = [...mains.map((s) => s.id), "rules", OVERVIEW_ID];
      const total = order.length;
      let finished = 0;
      const doOne = async (id: string): Promise<boolean> => {
        setFinalising(`Finalising (${finished} of ${total})…`);
        const result = await finaliseSection({ strategyId, sectionId: id });
        if (!result.ok || !result.content) {
          setFinaliseError(`${sections.find((s) => s.id === id)?.title ?? id}: ${result.error ?? "couldn't be finalised"}`);
          return false;
        }
        patch(id, { content: result.content });
        finished += 1;
        setFinalising(`Finalising (${finished} of ${total})…`);
        return true;
      };
      // The sections that summarise the rest go last, in order, so they use the final wording.
      const queue = [...mains.map((s) => s.id)];
      let ok = true;
      await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
          for (let id = queue.shift(); id && ok; id = queue.shift()) if (!(await doOne(id))) ok = false;
        })
      );
      if (ok) ok = await doOne("rules");
      if (ok) ok = await doOne(OVERVIEW_ID);
      if (!ok) return;
      const marked = await markFinalised(strategyId);
      if (marked.ok) setFinalisedAt(marked.finalisedAt ?? new Date().toISOString());
      else setFinaliseError(marked.error ?? "Couldn't lock the strategy.");
    } finally {
      setFinalising(null);
      setRunning(false);
    }
  }

  async function reopen() {
    if (!confirm("Reopen the draft? Every section goes back to its wording from before you finalised.")) return;
    setRunning(true);
    setFinaliseError(null);
    const result = await reopenStrategy(strategyId);
    setRunning(false);
    if (!result.ok) {
      setFinaliseError(result.error ?? "Couldn't reopen.");
      return;
    }
    for (const [id, content] of Object.entries(result.sections ?? {})) patch(id, { content });
    setFinalisedAt(null);
  }

  // Saves a headline or Our call typed over directly on a card. Returns an error message, or null.
  async function editText(id: string, field: "headline" | "ourCall", value: string): Promise<string | null> {
    const c = sections.find((x) => x.id === id)?.content;
    if (!c) return "Section not found";
    const text = value.trim();
    if (field === "headline" && !text) return "The headline can't be empty.";
    const result = await saveSectionEdit({ strategyId, sectionId: id, content: { ...c, [field]: text } });
    if (result.ok && result.content) {
      patch(id, { content: result.content, edited: true, status: "done", error: null });
      return null;
    }
    return result.error ?? "Couldn't save that.";
  }

  // Leaves a section out of the final strategy, or puts it back.
  async function setExcluded(id: string, excluded: boolean) {
    const before = sections.find((x) => x.id === id)?.content;
    if (!before) return;
    patch(id, { content: { ...before, excluded: excluded ? true : undefined } });
    const result = await setSectionExcluded({ strategyId, sectionId: id, excluded });
    if (!result.ok) patch(id, { content: before });
  }

  // Chooses whether a section's final headline is its headline or its Our call line.
  async function chooseText(id: string, useOurCall: boolean) {
    const before = sections.find((x) => x.id === id)?.content;
    if (!before) return;
    patch(id, { content: { ...before, useOurCall } });
    const result = await chooseFinalText({ strategyId, sectionId: id, useOurCall });
    if (!result.ok) patch(id, { content: before });
  }

  async function write(id: string) {
    patch(id, { status: "generating", error: null });
    const result = await generateSection({ strategyId, sectionId: id });
    if (result.ok && result.content) patch(id, { status: "done", content: result.content, edited: false, error: null });
    else patch(id, { status: "error", error: result.error ?? "Failed" });
  }

  // Has the tool look at each uploaded or shown image and describe it, a few
  // at a time, before any section is written. Returns false if it had to stop.
  async function lookAtImages(): Promise<boolean> {
    setImageError(null);
    let left = imagesLeft;
    while (left > 0) {
      const result = await describeDraftImages(strategyId);
      if (!result.ok) {
        setImageError(result.error ?? "Couldn't look at the images.");
        return false;
      }
      if (result.remaining >= left) break; // no progress, don't loop forever
      left = result.remaining;
      setImagesLeft(left);
    }
    setImagesLeft(0);
    return true;
  }

  async function writeAll() {
    setRunning(true);
    try {
      if (!(await lookAtImages())) return;
      const todo = sections.filter((s) => s.status !== "done");
      const main = todo.filter((s) => !s.derived).map((s) => s.id);
      const rules = todo.find((s) => s.id === "rules");
      const onePage = todo.find((s) => s.id === OVERVIEW_ID);

      if (main.length > 0) {
        await write(main[0]);
        const queue = main.slice(1);
        const workers = Array.from({ length: CONCURRENCY }, async () => {
          for (let id = queue.shift(); id; id = queue.shift()) await write(id);
        });
        await Promise.all(workers);
      }
      // These two read the sections above, so they go last and in order.
      if (rules) await write(rules.id);
      if (onePage) await write(onePage.id);
    } finally {
      setRunning(false);
    }
  }

  async function regenerate(s: DraftSection) {
    if (s.edited && !confirm("You've edited this section. Writing it again replaces your edits. Continue?")) return;
    setEditing(false);
    setRunning(true);
    try {
      if (!(await lookAtImages())) return;
      await write(s.id);
    } finally {
      setRunning(false);
    }
  }

  async function submitAnswer(sectionId: string, question: string, answer: string | null) {
    setSavingAnswer(true);
    setAnswerError(null);
    setUpdateNote(null);
    const result = await saveAnswer({ strategyId, sectionId, question, answer });
    setSavingAnswer(false);
    if (result.ok && result.content) {
      patch(sectionId, { content: result.content });
      setAnswering(null);
      setAnswerText("");
    } else setAnswerError(result.error ?? "Couldn't save the answer");
  }

  // Rewrites every section that has an answer not yet used, then the two
  // sections that summarise the rest. Sections edited by hand are left alone
  // so their edits aren't lost; they keep the answer until written again.
  async function updateStrategy() {
    const waiting = sections.filter((s) => s.content?.answers?.some((a) => !a.applied));
    const skipped = waiting.filter((s) => s.edited && !s.derived);
    const todo = waiting.filter((s) => !s.edited && !s.derived).map((s) => s.id);
    setUpdateNote(null);
    setRunning(true);
    try {
      const queue = [...todo];
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
          for (let id = queue.shift(); id; id = queue.shift()) await write(id);
        })
      );
      const rules = sections.find((s) => s.id === "rules" && s.content && !s.edited);
      const onePage = sections.find((s) => s.id === OVERVIEW_ID && s.content && !s.edited);
      if (rules) await write(rules.id);
      if (onePage) await write(onePage.id);
      setUpdateNote(
        skipped.length > 0
          ? `Updated. ${skipped.map((s) => s.number || s.title).join(", ")} ${skipped.length === 1 ? "was" : "were"} edited by hand, so ${skipped.length === 1 ? "it was" : "they were"} left as is. Press Write again on ${skipped.length === 1 ? "it" : "them"} to use the answer.`
          : "Strategy updated with your answers."
      );
    } finally {
      setRunning(false);
    }
  }

  const view = present || locked; // read-only: presenting, or finalised
  const overview = sections.find((s) => s.id === OVERVIEW_ID)!;
  const overviewParsed = useMemo(() => (overview.content ? parseOverview(overview.content.points) : null), [overview.content]);
  const doneCount = sections.filter((s) => s.status === "done").length;

  const grouped = useMemo(
    () =>
      PHASES.map((p) => ({
        key: p.id as string,
        order: p.order,
        label: p.label,
        items: sections.filter((s) => s.part === p.id),
      })),
    [sections]
  );

  // Every "to confirm" note across the draft, grouped by section.
  const confirmGroups = useMemo(
    () =>
      sections
        .filter((s) => s.content && !s.content.excluded && s.content.toConfirm.length > 0)
        .map((s) => ({ section: s, items: s.content!.toConfirm })),
    [sections]
  );
  const confirmTotal = confirmGroups.reduce((n, g) => n + g.items.length, 0);
  const answeredGroups = useMemo(
    () =>
      sections
        .filter((s) => s.content?.answers && s.content.answers.length > 0)
        .map((s) => ({ section: s, items: s.content!.answers! })),
    [sections]
  );
  const answeredTotal = answeredGroups.reduce((n, g) => n + g.items.length, 0);
  const pendingTotal = answeredGroups.reduce((n, g) => n + g.items.filter((a) => !a.applied).length, 0);

  async function copyAll() {
    const ordered = [...sections.filter((s) => s.id === OVERVIEW_ID), ...sections.filter((s) => s.id !== OVERVIEW_ID)];
    const md = ordered
      .filter((s) => s.content && !s.content.excluded)
      .map((s) => toMarkdown(s))
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Couldn't copy. Your browser blocked clipboard access.");
    }
  }

  function jump(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const openSection = openId ? sections.find((s) => s.id === openId) ?? null : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[168px_minmax(0,1fr)]">
      <nav aria-label="Contents" className="hidden lg:block print:hidden">
        <ul className="sticky top-24 flex flex-col gap-1 text-sm">
          <NavItem label="On a page" onClick={() => jump("on-a-page")} />
          {grouped.map((g) => (
            <NavItem
              key={g.key}
              label={g.label}
              dot={DOT[phaseDot(g.items)]}
              meta={`${g.items.filter((s) => s.status === "done").length}/${g.items.length}`}
              onClick={() => jump(`phase-${g.key}`)}
            />
          ))}
          {!view && <NavItem label={`To confirm (${confirmTotal})`} onClick={() => jump("to-confirm")} />}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-col gap-10">
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          {!view && (
            <button
              type="button"
              onClick={writeAll}
              disabled={running || doneCount === sections.length}
              className="group rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50"
            ><span className="inline-flex items-center gap-3">{running ? (imagesLeft > 0 ? "Looking at the images…" : "Writing…") : doneCount === 0 ? "Write the strategy" : doneCount === sections.length ? "All sections written" : "Write remaining sections"}<ArrowIcon direction="right" /></span></button>
          )}
          {!view && (
            <span role="status" className="text-sm text-white/60">
              {running && imagesLeft > 0
                ? `Looking at the images (${imagesLeft} left)`
                : `${doneCount} of ${sections.length} sections written`}
            </span>
          )}
          {!view && imageError && <span className="text-sm text-red-300">{imageError}</span>}
          {!present && !locked && doneCount === sections.length && (
            <button
              type="button"
              onClick={finaliseAll}
              disabled={running}
              className="rounded-xl border border-brand px-5 py-2.5 font-semibold text-white transition hover:bg-brand/20 disabled:opacity-50"
            >
              {finalising ?? "Finalise strategy"}
            </button>
          )}
          {!present && locked && (
            <span className="flex items-center gap-3 text-sm text-white/70">
              <span className="rounded-lg bg-emerald-400/20 px-3 py-1 font-medium text-emerald-200">Final version</span>
              <button type="button" onClick={reopen} disabled={running} className="underline hover:text-white disabled:opacity-50">
                Reopen to edit
              </button>
            </span>
          )}
          {!present && locked && (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              {shareToken ? (
                <>
                  <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className="w-64 rounded-lg glass-field px-3 py-2 text-white/80" />
                  <button type="button" onClick={copyShare} className="rounded-xl glass px-3 py-2 font-medium text-white">
                    {shareCopied ? "Copied" : "Copy link"}
                  </button>
                  <a href={`${SITE_URL}/s/${shareToken}`} target="_blank" rel="noreferrer" className="rounded-xl glass px-3 py-2 font-medium text-white">
                    Open page
                  </a>
                  <button type="button" onClick={turnOffShare} disabled={sharing} className="text-white/50 underline hover:text-white disabled:opacity-50">
                    Turn off link
                  </button>
                </>
              ) : (
                <button type="button" onClick={turnOnShare} disabled={sharing || running} className="group rounded-xl glass-btn px-4 py-2 font-medium disabled:opacity-50"><span className="inline-flex items-center gap-3">{sharing ? "Making the link…" : "Create client link"}<ArrowIcon direction="right" /></span></button>
              )}
            </span>
          )}
          {!present && finaliseError && <span className="text-sm text-red-300">{finaliseError}</span>}
          <div className="ml-auto flex items-center gap-2">
            {!present && (
              <button
                type="button"
                onClick={copyAll}
                disabled={doneCount === 0}
                className="rounded-xl glass px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                {copied ? "Copied" : "Copy everything"}
              </button>
            )}
            {present && (
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-xl glass px-4 py-2 text-sm font-medium text-white"
              >
                Print or save as PDF
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPresent((v) => !v);
                setOpenId(null);
                setEditing(false);
              }}
              aria-pressed={present}
              className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                present ? "border-brand bg-brand/20 text-white" : "border-white/20 text-white hover:bg-white/10"
              }`}
            >
              {present ? "Back to editing" : "Present view"}
            </button>
          </div>
        </div>

        <Poster
          id="on-a-page"
          section={overview}
          parsed={overviewParsed}
          present={view}
          busy={running}
          onEdit={() => {
            setOpenId(overview.id);
            setEditing(true);
          }}
          onWrite={() => regenerate(overview)}
          picked={picked}
          onToggle={togglePart}
        />

        {!view && overview.content && (
          <div
            className={`flex flex-col gap-3 rounded-xl border p-4 print:hidden ${
              picked.length > 0
                ? "sticky bottom-3 z-30 max-h-[70vh] overflow-y-auto border-brand/60 bg-[#2b0612] shadow-2xl shadow-black/60"
                : "border-white/15 bg-white/[0.04]"
            }`}
          >
            {picked.length === 0 ? (
              <p className="text-sm text-white/60">Want something different? Click any part of the strategy above to select it. Then type your own wording, tell the writer what to change, or have it try again.</p>
            ) : (
              <>
                <p className="text-sm text-white/70">
                  {picked.length} selected.{" "}
                  <button type="button" onClick={clearSelection} className="underline hover:text-white">
                    Clear selection
                  </button>
                </p>
                {picked.map((part) => (
                  <label key={part} className="flex flex-col gap-1 text-sm text-white/60">
                    {partLabel(overview.content!, part)}
                    <textarea
                      value={edits[part] ?? ""}
                      onChange={(e) => setEdits((prev) => ({ ...prev, [part]: e.target.value }))}
                      rows={part === "headline" || part === "summary" ? 3 : 2}
                      className="w-full rounded-lg glass-field px-3 py-2 text-base text-white"
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 text-sm text-white/60">
                  Or tell the writer what to change (optional for Try again)
                  <textarea
                    value={changeText}
                    onChange={(e) => setChangeText(e.target.value)}
                    rows={2}
                    placeholder="e.g. make this punchier, drop the mention of awards"
                    className="w-full rounded-lg glass-field px-3 py-2 text-base text-white placeholder:text-white/35"
                  />
                </label>
                {changeError && <p className="text-sm text-red-300">{changeError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={saveTyped}
                    disabled={changing || picked.every((p) => (edits[p] ?? "").trim() === partText(overview.content!, p))}
                    className="group rounded-xl glass-btn px-4 py-2 font-medium disabled:opacity-50"
                  ><span className="inline-flex items-center gap-3">Save my wording<ArrowIcon direction="right" /></span></button>
                  <button
                    type="button"
                    onClick={() => applyChange(false)}
                    disabled={changing || !changeText.trim()}
                    className="rounded-xl glass px-4 py-2 font-medium text-white disabled:opacity-50"
                  >
                    {changing ? "Working…" : "Make the change"}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyChange(true)}
                    disabled={changing}
                    className="rounded-xl glass px-4 py-2 font-medium text-white disabled:opacity-50"
                  >
                    Try again
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {!view && (confirmTotal > 0 || answeredTotal > 0) && (
          <section id="to-confirm" className="scroll-mt-24 rounded-xl border border-amber-400/40 bg-amber-400/10 print:hidden">
            <button
              type="button"
              onClick={() => setConfirmOpen((v) => !v)}
              aria-expanded={confirmOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-amber-200"
            >
              <span>
                {confirmTotal > 0 ? (
                  <>
                    <span className="font-semibold">{confirmTotal} things to confirm</span> before this goes to the client
                  </>
                ) : (
                  <span className="font-semibold">Everything confirmed</span>
                )}
              </span>
              <span className="text-sm">{confirmOpen ? "Hide" : "Review all"}</span>
            </button>
            {pendingTotal > 0 && (
              <div className="flex flex-wrap items-center gap-3 border-t border-amber-400/30 px-4 py-3">
                <p className="text-sm text-amber-100">
                  {pendingTotal} answer{pendingTotal === 1 ? "" : "s"} saved but not in the strategy yet.
                </p>
                <button
                  type="button"
                  onClick={updateStrategy}
                  disabled={running}
                  className="group rounded-xl glass-btn px-4 py-1.5 text-sm font-medium disabled:opacity-50"
                ><span className="inline-flex items-center gap-3">{running ? "Updating…" : "Update the strategy"}<ArrowIcon direction="right" /></span></button>
              </div>
            )}
            {updateNote && !running && (
              <p role="status" className="border-t border-amber-400/30 px-4 py-3 text-sm text-amber-100">
                {updateNote}
              </p>
            )}
            {confirmOpen && (
              <div className="flex flex-col gap-4 border-t border-amber-400/30 px-4 py-4">
                {confirmGroups.map(({ section: s, items }) => (
                  <div key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenId(s.id);
                        setEditing(false);
                      }}
                      className="text-sm font-semibold text-white underline-offset-4 hover:underline"
                    >
                      {s.number ? `${s.number} ` : ""}
                      {s.title}
                    </button>
                    <ul className="mt-1 flex flex-col gap-1">
                      {items.map((t) => {
                        const key = `${s.id}|${t}`;
                        const open = answering === key;
                        return (
                          <li key={key} className="rounded-lg">
                            <button
                              type="button"
                              onClick={() => {
                                setAnswering(open ? null : key);
                                setAnswerText("");
                                setAnswerError(null);
                              }}
                              aria-expanded={open}
                              className="flex w-full items-start gap-2 rounded-lg px-2 py-1 text-left text-sm text-amber-100/90 transition hover:bg-white/10"
                            >
                              <span aria-hidden="true" className="mt-0.5 text-amber-300">
                                {open ? "▾" : "▸"}
                              </span>
                              <span>{t}</span>
                            </button>
                            {open && (
                              <div className="ml-6 mt-1 flex flex-col gap-2 pb-2">
                                <textarea
                                  autoFocus
                                  rows={3}
                                  value={answerText}
                                  onChange={(e) => setAnswerText(e.target.value)}
                                  placeholder="Your answer. It will be treated as true when the strategy is updated."
                                  aria-label={`Answer: ${t}`}
                                  className={fieldClass}
                                />
                                <div className="flex flex-wrap items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => submitAnswer(s.id, t, answerText)}
                                    disabled={savingAnswer || !answerText.trim()}
                                    className="group rounded-xl glass-btn px-4 py-1.5 text-sm font-medium disabled:opacity-50"
                                  ><span className="inline-flex items-center gap-3">{savingAnswer ? "Saving…" : "Save answer"}<ArrowIcon direction="right" /></span></button>
                                  <button
                                    type="button"
                                    onClick={() => submitAnswer(s.id, t, null)}
                                    disabled={savingAnswer}
                                    className="text-sm text-white/60 hover:text-white disabled:opacity-40"
                                  >
                                    Not relevant
                                  </button>
                                  {answerError && <span className="text-sm text-red-300">{answerError}</span>}
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {answeredTotal > 0 && (
                  <details className="text-sm text-amber-100/80">
                    <summary className="cursor-pointer text-amber-200">Answered ({answeredTotal})</summary>
                    <div className="mt-2 flex flex-col gap-3">
                      {answeredGroups.map(({ section: s, items }) => (
                        <div key={s.id}>
                          <p className="font-semibold text-white">
                            {s.number ? `${s.number} ` : ""}
                            {s.title}
                          </p>
                          <ul className="mt-1 flex flex-col gap-2">
                            {items.map((a, i) => (
                              <li key={i}>
                                <p className="text-amber-100/70">{a.question}</p>
                                <p className="text-white">
                                  {a.answer === NOT_RELEVANT ? "Not relevant" : a.answer}
                                  {!a.applied && <span className="ml-2 text-xs text-amber-300">not in the strategy yet</span>}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </section>
        )}

        {grouped.map((g) => (
          <section key={g.key} id={`phase-${g.key}`} className="flex scroll-mt-24 flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">
                Phase {g.order} · {g.label}
              </h2>
              {overviewParsed?.phases[g.key] && <p className="text-lg leading-snug text-white">{overviewParsed.phases[g.key]}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {g.items.map((s) => (
                <SectionTile
                  key={s.id}
                  section={s}
                  present={view}
                  busy={running}
                  onOpen={() => {
                    setOpenId(s.id);
                    setEditing(false);
                  }}
                  onWrite={() => regenerate(s)}
                  onChoose={(v) => chooseText(s.id, v)}
                  onEditText={(field, value) => editText(s.id, field, value)}
                  onExclude={(v) => setExcluded(s.id, v)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {openSection && (
        <Drawer
          section={openSection}
          strategyId={strategyId}
          editing={editing}
          present={view}
          busy={running}
          onClose={() => {
            setOpenId(null);
            setEditing(false);
          }}
          onChoose={(v) => chooseText(openSection.id, v)}
          onExclude={(v) => setExcluded(openSection.id, v)}
          onEdit={() => setEditing(true)}
          onCancelEdit={() => setEditing(false)}
          onSaved={(content) => {
            patch(openSection.id, { content, edited: true });
            setEditing(false);
          }}
          onWrite={() => regenerate(openSection)}
        />
      )}
    </div>
  );
}

function NavItem({ label, dot, meta, onClick }: { label: string; dot?: string; meta?: string; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-white/70 transition hover:bg-white/10 hover:text-white"
      >
        {dot ? <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} /> : <span aria-hidden="true" className="size-2 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {meta && <span className="text-xs text-white/40">{meta}</span>}
      </button>
    </li>
  );
}

// The strategy on a page: the first thing read. One sentence for the whole
// strategy, one short paragraph, and one conclusion per phase.
function Poster({
  id,
  section: s,
  parsed,
  present,
  busy,
  onEdit,
  onWrite,
  picked,
  onToggle,
}: {
  id: string;
  section: DraftSection;
  parsed: ReturnType<typeof parseOverview> | null;
  present: boolean;
  busy: boolean;
  onEdit: () => void;
  onWrite: () => void;
  picked: string[];
  onToggle: (part: string) => void;
}) {
  const c = s.content;
  // Each part can be clicked to select it for a change, except when presenting.
  const pick = (part: string, className = "") => ({
    role: present ? undefined : "button",
    tabIndex: present ? undefined : 0,
    "aria-pressed": present ? undefined : picked.includes(part),
    onClick: present ? undefined : () => onToggle(part),
    onKeyDown: present ? undefined : (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(part); } },
    className: `${className} ${present ? "" : "cursor-pointer rounded-lg transition hover:bg-white/[0.06]"} ${picked.includes(part) ? "outline outline-2 outline-offset-4 outline-brand" : ""}`,
  });
  return (
    <article id={id} className="scroll-mt-24 flex flex-col gap-6 rounded-2xl border border-brand/50 bg-brand/[0.07] p-6 sm:p-8">
      <header className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Strategy on a page</p>
        {!present && (
          <div className="flex shrink-0 items-center gap-3 text-sm print:hidden">
            {s.edited && <span className="text-white/40">Edited</span>}
            {c && (
              <button type="button" onClick={onEdit} disabled={busy} className="text-white/60 hover:text-white disabled:opacity-40">
                Edit
              </button>
            )}
            <button type="button" onClick={onWrite} disabled={busy} className="text-white/60 hover:text-white disabled:opacity-40">
              {c ? "Write again" : "Write this"}
            </button>
          </div>
        )}
      </header>

      {s.status === "generating" && <p className="text-white/60">Writing…</p>}
      {s.status === "error" && <p className="text-red-300">{s.error}</p>}
      {!c && s.status !== "generating" && s.status !== "error" && (
        <p className="text-white/50">Written last, once the sections below are done. Press &ldquo;Write the strategy&rdquo; above.</p>
      )}

      {c && (
        <>
          <h2 {...pick("headline", "font-display text-3xl leading-tight sm:text-4xl")}>{c.headline}</h2>
          <p {...pick("summary", "max-w-3xl text-lg text-white/80")}>{c.summary}</p>
          {parsed && Object.keys(parsed.phases).length > 0 ? (
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PHASE_LINES.filter((p) => parsed.phases[p.key]).map((p, i) => (
                <div key={p.key} {...pick(`point:${c.points.findIndex((pt) => new RegExp(`^${p.label}\\s*:`, "i").test(pt))}`, "rounded-xl bg-black/25 p-4")}>
                  <span className="font-display text-2xl text-brand">{i + 1}</span>
                  <dt className="mt-1 text-sm font-semibold">{p.label}</dt>
                  <dd className="mt-1 text-sm leading-snug text-white/75">{parsed.phases[p.key]}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <ul className="flex list-disc flex-col gap-2 pl-5 text-white/80">
              {c.points.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
          {c.ourCall && (
            <p {...pick("ourCall", "border-t border-white/15 pt-5 text-white")}>
              <span className="mr-2 text-xs font-semibold uppercase tracking-[0.14em] text-brand">Our call</span>
              {c.ourCall}
            </p>
          )}
        </>
      )}
    </article>
  );
}

// "Final version uses: Headline | Our call". The unchosen text is dropped when the strategy is finalised.
function FinalChoice({ content: c, onChoose, inDrawer = false }: { content: SectionContent; onChoose: (useOurCall: boolean) => void; inDrawer?: boolean }) {
  const pill = (active: boolean, label: string, value: boolean) => (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onChoose(value)}
      className={`rounded-xl px-3 py-1 text-xs font-medium transition ${active ? "glass-btn" : "glass text-white/65 hover:text-white"}`}
    >
      {label}
    </button>
  );
  return (
    <div className={`flex flex-wrap items-center gap-2 text-xs text-white/50 print:hidden ${inDrawer ? "rounded-xl glass-field px-4 py-3" : "border-t border-white/10 px-4 py-2"}`}>
      <span>Final version uses</span>
      {pill(!c.useOurCall, "Headline", false)}
      {pill(Boolean(c.useOurCall), "Our call", true)}
    </div>
  );
}

function SectionTile({
  section: s,
  present,
  busy,
  onOpen,
  onWrite,
  onChoose,
  onEditText,
  onExclude,
}: {
  section: DraftSection;
  present: boolean;
  busy: boolean;
  onOpen: () => void;
  onWrite: () => void;
  onChoose: (useOurCall: boolean) => void;
  onEditText: (field: "headline" | "ourCall", value: string) => Promise<string | null>;
  onExclude: (excluded: boolean) => void;
}) {
  const chip = STATUS_CHIP[s.coverage];
  const c = s.content;
  const confirmCount = c?.toConfirm.length ?? 0;
  const [editingField, setEditingField] = useState<"headline" | "ourCall" | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const startEdit = (field: "headline" | "ourCall") => {
    if (!c) return;
    setText(field === "headline" ? c.headline : c.ourCall);
    setEditError(null);
    setEditingField(field);
  };
  async function saveEdit() {
    if (!editingField) return;
    setSaving(true);
    const error = await onEditText(editingField, text);
    setSaving(false);
    if (error) setEditError(error);
    else setEditingField(null);
  }
  // A text box for the part being edited, in place of the text.
  const editor = (
    <div className="flex flex-col gap-2">
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditingField(null);
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) saveEdit();
        }}
        rows={editingField === "headline" ? 3 : 4}
        aria-label={editingField === "headline" ? "Headline" : "Our call"}
        className="w-full rounded-lg glass-field px-3 py-2 text-sm text-white outline-none"
      />
      {editError && <span className="text-xs text-red-300">{editError}</span>}
      <span className="flex items-center gap-3 text-xs">
        <button type="button" onClick={saveEdit} disabled={saving} className="group rounded-xl glass-btn px-3 py-1.5 font-medium disabled:opacity-50"><span className="inline-flex items-center gap-3">{saving ? "Saving…" : "Save"}<ArrowIcon direction="right" /></span></button>
        <button type="button" onClick={() => setEditingField(null)} disabled={saving} className="text-white/60 hover:text-white">
          Cancel
        </button>
      </span>
    </div>
  );
  return (
    <div className={`flex flex-col rounded-xl glass-still transition hover:border-white/30 print:break-inside-avoid ${c?.excluded ? "border-dashed opacity-55" : ""}`}>
      {present || !c ? (
        <button
          type="button"
          onClick={c ? onOpen : undefined}
          disabled={!c}
          className="flex flex-1 flex-col gap-2 p-4 text-left disabled:cursor-default"
        >
          <span className="flex items-center justify-between gap-2 text-xs text-white/50">
            <span>
              {s.number && <span className="mr-1.5">{s.number}</span>}
              {s.title}
            </span>
            {!present && chip && <span className={chip.className}>{chip.label}</span>}
          </span>
          {c ? (
            <>
              <span className={`text-base font-semibold leading-snug transition-opacity ${c.useOurCall && c.ourCall ? "opacity-50" : ""}`}>{c.headline}</span>
              <span className={`line-clamp-3 text-sm transition-opacity ${c.useOurCall ? "text-white" : "text-white/65"}`}>
                {c.ourCall && <span className="font-semibold text-brand">Our call: </span>}
                {c.ourCall || c.summary}
              </span>
            </>
          ) : s.status === "generating" ? (
            <span className="text-sm text-white/60">Writing…</span>
          ) : s.status === "error" ? (
            <span className="text-sm text-red-300">{s.error}</span>
          ) : (
            <span className="text-sm text-white/40">Not written yet.</span>
          )}
        </button>
      ) : (
        <div className="flex flex-1 flex-col gap-2 p-4">
          <button type="button" onClick={onOpen} className="flex items-center justify-between gap-2 text-left text-xs text-white/50 hover:text-white/80">
            <span>
              {s.number && <span className="mr-1.5">{s.number}</span>}
              {s.title}
            </span>
            <span className="flex items-center gap-2">
              {chip && <span className={chip.className}>{chip.label}</span>}
              <span aria-hidden>Open &rsaquo;</span>
            </span>
          </button>
          {editingField === "headline" ? (
            editor
          ) : (
            <button type="button" onClick={() => startEdit("headline")} title="Click to edit" className={`group text-left text-base font-semibold leading-snug transition-opacity ${c.useOurCall && c.ourCall ? "opacity-50" : ""}`}>
              {c.headline}
              <span className="ml-2 text-xs font-normal text-white/0 transition group-hover:text-white/50">Edit</span>
            </button>
          )}
          {c.ourCall ? (
            editingField === "ourCall" ? (
              editor
            ) : (
              <button type="button" onClick={() => startEdit("ourCall")} title="Click to edit" className={`group text-left text-sm transition-opacity ${c.useOurCall ? "text-white" : "text-white/65"}`}>
                <span className="line-clamp-3">
                  <span className="font-semibold text-brand">Our call: </span>
                  {c.ourCall}
                </span>
                <span className="text-xs text-white/0 transition group-hover:text-white/50">Edit</span>
              </button>
            )
          ) : (
            <span className="line-clamp-3 text-sm text-white/65">{c.summary}</span>
          )}
        </div>
      )}
      {!present && c && c.ourCall && !c.excluded && <FinalChoice content={c} onChoose={onChoose} />}
      {!present && (
        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-2 text-xs text-white/50 print:hidden">
          <span>
            {s.derived ? "From the sections above" : s.respondents == null ? "From documents" : s.respondents === 0 ? "No answers yet" : `n=${s.respondents}`}
            {confirmCount > 0 && <span className="text-amber-300/90"> · {confirmCount} to confirm</span>}
            {s.edited && <span> · Edited</span>}
            {c?.excluded && <span className="text-amber-300/90"> · Left out of final</span>}
          </span>
          {!c && s.status !== "generating" && (
            <button type="button" onClick={onWrite} disabled={busy} className="text-white/60 hover:text-white disabled:opacity-40">
              Write this
            </button>
          )}
          {c && s.id !== OVERVIEW_ID && (
            <button type="button" onClick={() => onExclude(!c.excluded)} className={c.excluded ? "font-semibold text-brand hover:opacity-80" : "text-white/50 hover:text-white"}>
              {c.excluded ? "Put back in final" : "Leave out of final"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Drawer({
  section: s,
  strategyId,
  editing,
  present,
  busy,
  onClose,
  onEdit,
  onCancelEdit,
  onSaved,
  onWrite,
  onChoose,
  onExclude,
}: {
  section: DraftSection;
  strategyId: string;
  editing: boolean;
  present: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSaved: (c: SectionContent) => void;
  onWrite: () => void;
  onChoose: (useOurCall: boolean) => void;
  onExclude: (excluded: boolean) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<Element | null>(null);

  useEffect(() => {
    returnTo.current = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (returnTo.current instanceof HTMLElement) returnTo.current.focus();
    };
  }, []);

  // Escape closes the panel, but never while editing: that would throw away
  // unsaved changes. Cancel is the way out of an edit.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !editing) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editing, onClose]);

  const c = s.content;
  return (
    <div className="fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true" aria-label={`${s.number} ${s.title}`}>
      <button type="button" aria-label="Close" onClick={editing ? undefined : onClose} className="absolute inset-0 bg-black/60" />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-xl flex-col gap-5 overflow-y-auto border-l border-white/15 bg-ink p-6 sm:p-8">
        <header className="flex items-start justify-between gap-3">
          <p className="text-sm text-white/50">
            {s.number && <span className="mr-2">{s.number}</span>}
            {s.title}
          </p>
          <div className="flex shrink-0 items-center gap-4 text-sm">
            {!present && c && !editing && (
              <button type="button" onClick={onEdit} disabled={busy} className="text-white/60 hover:text-white disabled:opacity-40">
                Edit
              </button>
            )}
            {!present && !editing && (
              <button type="button" onClick={onWrite} disabled={busy} className="text-white/60 hover:text-white disabled:opacity-40">
                {c ? "Write again" : "Write this"}
              </button>
            )}
            <button ref={closeRef} type="button" onClick={editing ? undefined : onClose} disabled={editing} className="text-white/60 hover:text-white disabled:opacity-30">
              Close
            </button>
          </div>
        </header>

        {s.status === "generating" && <p className="text-white/60">Writing…</p>}
        {s.status === "error" && <p className="text-red-300">{s.error}</p>}

        {c && !editing && s.id !== OVERVIEW_ID && !present && (
          <button type="button" onClick={() => onExclude(!c.excluded)} className={`w-fit rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${c.excluded ? "border-brand text-brand hover:bg-brand/10" : "border-white/20 text-white/70 hover:bg-white/10 hover:text-white"}`}>
            {c.excluded ? "Left out of final. Put back" : "Leave out of final"}
          </button>
        )}
        {c && !editing && <SectionDetail content={c} present={present} onChoose={onChoose} />}
        {c && editing && <SectionEditor strategyId={strategyId} sectionId={s.id} content={c} onCancel={onCancelEdit} onSaved={onSaved} />}
      </aside>
    </div>
  );
}

function SectionDetail({ content: c, present, onChoose }: { content: SectionContent; present: boolean; onChoose: (useOurCall: boolean) => void }) {
  return (
    <div className="flex flex-col gap-5">
      {!present && c.ourCall && <FinalChoice content={c} onChoose={onChoose} inDrawer />}
      <h3 className="font-display text-2xl leading-tight">{c.headline}</h3>
      {c.ourCall && (
        <div className="rounded-xl border border-brand/40 bg-brand/10 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Our call</p>
          <p className="mt-1 text-white">{c.ourCall}</p>
        </div>
      )}
      <p className="text-white/80">{c.summary}</p>
      {c.points.length > 0 && (
        <ul className="flex list-disc flex-col gap-2 pl-5 text-white/80">
          {c.points.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
      {c.quotes.length > 0 && (
        <ul className="flex flex-col gap-3">
          {c.quotes.map((q, i) => (
            <li key={i} className="border-l-2 border-brand/60 pl-4">
              <p className="font-display text-lg leading-snug text-white/95">&ldquo;{q.text}&rdquo;</p>
              <p className="mt-1 text-xs text-white/40">{q.source}</p>
            </li>
          ))}
        </ul>
      )}
      {!present && c.toConfirm.length > 0 && (
        <div className="text-sm text-amber-300/90">
          <p className="font-semibold">To confirm before showing the client</p>
          <ul className="mt-1 list-disc pl-5">
            {c.toConfirm.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {!present && <p className="text-xs text-white/40">{c.basedOn}</p>}
    </div>
  );
}

const fieldClass =
  "w-full rounded-xl glass-field px-3 py-2 text-white outline-none";

function SectionEditor({
  strategyId,
  sectionId,
  content,
  onCancel,
  onSaved,
}: {
  strategyId: string;
  sectionId: string;
  content: SectionContent;
  onCancel: () => void;
  onSaved: (c: SectionContent) => void;
}) {
  const [draft, setDraft] = useState<SectionContent>(content);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lists are edited as one line per item.
  const lines = (a: string[]) => a.join("\n");
  const split = (v: string) => v.split("\n");

  async function save() {
    setSaving(true);
    setError(null);
    const result = await saveSectionEdit({ strategyId, sectionId, content: draft });
    setSaving(false);
    if (result.ok && result.content) onSaved(result.content);
    else setError(result.error ?? "Couldn't save");
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm text-white/60">
        Headline
        <textarea rows={2} value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-white/60">
        Summary
        <textarea rows={4} value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-white/60">
        Points (one per line)
        <textarea rows={6} value={lines(draft.points)} onChange={(e) => setDraft({ ...draft, points: split(e.target.value) })} className={fieldClass} />
      </label>
      {draft.quotes.length > 0 && (
        <div className="flex flex-col gap-2 text-sm text-white/60">
          Quotes (remove any you don&apos;t want; the words can&apos;t be changed)
          {draft.quotes.map((q, i) => (
            <div key={i} className="flex items-start gap-3 rounded-lg bg-black/30 p-3">
              <p className="min-w-0 flex-1 text-white/80">&ldquo;{q.text}&rdquo;</p>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, quotes: draft.quotes.filter((_, j) => j !== i) })}
                className="shrink-0 text-white/40 hover:text-red-400"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      <label className="flex flex-col gap-1 text-sm text-white/60">
        Our call
        <textarea rows={3} value={draft.ourCall} onChange={(e) => setDraft({ ...draft, ourCall: e.target.value })} className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-white/60">
        To confirm (one per line, clear it when done)
        <textarea rows={3} value={lines(draft.toConfirm)} onChange={(e) => setDraft({ ...draft, toConfirm: split(e.target.value) })} className={fieldClass} />
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="group rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50"
        ><span className="inline-flex items-center gap-3">{saving ? "Saving…" : "Save"}<ArrowIcon direction="right" /></span></button>
        <button type="button" onClick={onCancel} disabled={saving} className="text-sm text-white/60 hover:text-white">
          Cancel
        </button>
        {error && <span className="text-sm text-red-300">{error}</span>}
      </div>
    </div>
  );
}

function toMarkdown(s: DraftSection): string {
  const c = s.content!;
  const out = [`## ${s.number ? `${s.number} ` : ""}${s.title}`, `**${c.headline}**`, c.summary];
  if (c.points.length) out.push(c.points.map((p) => `- ${p}`).join("\n"));
  for (const q of c.quotes) out.push(`> "${q.text}"  \n> *${q.source}*`);
  if (c.ourCall) out.push(`**Our call:** ${c.ourCall}`);
  if (c.toConfirm.length) out.push(`*To confirm:* ${c.toConfirm.join("; ")}`);
  return out.join("\n\n");
}
