"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PhaseId } from "@/lib/types";
import type { DecisionContent, NeverItem } from "@/lib/brand/decisions";
import { defaultText } from "@/lib/brand/view";
import { DecisionsNav, scrollToId, type ReadMode } from "./decisions-nav";
import { LogoMark } from "@/components/logo";
import { CommentBar, CommentSlot, CommentsProvider, LooseComments, useCommentsContext, type CommentItem, type CommentsApi } from "./comments";
import { usePdf } from "./use-pdf";
import "./decisions.css";

// Skim keeps every Rule and Proof folded; Read opens them all (the client page's menu bar switches it).
const ReadContext = createContext<ReadMode>("skim");

// The brand strategy page: a headline, a map of the four phases, then each
// phase with its decisions. One component serves the client's private link
// (read-only) and the facilitator's draft (every piece of text editable
// where it sits), so what Chris edits is exactly what the client sees.

export interface ViewDecision {
  id: string;
  title: string;
  content: DecisionContent | null;
  status?: "pending" | "generating" | "done" | "error";
  error?: string | null;
}

export interface ViewPhase {
  id: PhaseId;
  order: number;
  name: string;
  blurb: string;
  summary: string;
  decisions: ViewDecision[];
}

export interface ViewData {
  brand: string;
  headline: string;
  phases: ViewPhase[];
  never: NeverItem[];
  text?: Record<string, string>; // titles, labels and other wording; anything missing reads as usual
}

// Everything the editor needs to change the data. Passing it turns on editing.
export interface EditorApi {
  busy: ReadonlySet<string>; // decision ids (and "overview") being written
  onHeadline(text: string): void;
  onText(key: string, value: string): void;
  onSummary(phase: PhaseId, text: string): void;
  onNever(index: number, patch: Partial<NeverItem>): void;
  onNeverAdd(): void;
  onNeverRemove(index: number): void;
  onDecision(id: string, patch: Partial<DecisionContent>): void;
  onQuote(id: string, text: string): void;
  onRewrite(id: string, instruction: string): void;
  onCommit(id: string): void; // "overview" or a decision id, called when a field loses focus
}

const noSubscribe = () => () => {};

// "plain" is the black Figma look. "discovery" is the same page, same sizes and spacing, in the
// client-facing discovery tool's colours: maroon ground with the grain glow, frosted maroon panels, coral titles.
export type Look = "plain" | "discovery";

export function DecisionsView({ data, editor, look = "plain", nav = false, logoUrl, pdfUrl, comments = null }: { data: ViewData; editor?: EditorApi; look?: Look; nav?: boolean; logoUrl?: string; pdfUrl?: string; comments?: CommentsApi | null }) {
  const root = useRef<HTMLDivElement>(null);
  const editing = Boolean(editor);
  const disco = look === "discovery" && !editing;
  const pdf = usePdf(pdfUrl);
  const t = { ...defaultText(data.brand), ...data.text };
  // One line of page wording: plain on the client page, editable where it sits on the draft.
  const line = (key: string, label: string, className = "", center = false) => (
    <Field value={t[key]} editable={editing} onChange={(v) => editor?.onText(key, v)} onBlur={() => editor?.onCommit("overview")} className={className} placeholder={label} center={center} />
  );
  const [mode, setMode] = useState<ReadMode>("skim");

  // Mark the page as scripted, so the resting (no-JS) state is the finished
  // page, and fade decisions that are away from the middle of the screen.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.classList.add("dx-js"); // set straight away so nothing flashes; the render below keeps it
    if (editing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) (e.target as HTMLElement).dataset.active = e.isIntersecting ? "true" : "false";
      },
      { rootMargin: "-32% 0px -32% 0px", threshold: 0 }
    );
    const decisions = el.querySelectorAll<HTMLElement>(".dx-decision");
    decisions.forEach((d) => io.observe(d));
    return () => io.disconnect();
  }, [editing, data.phases]);

  // A soft light follows the pointer across the glass panels (mouse and trackpad only).
  useEffect(() => {
    const el = root.current;
    if (!el || editing) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onMove = (e: PointerEvent) => {
      const panel = (e.target as Element).closest<HTMLElement>(".dx-box, .dx-never-box, .dx-close-card");
      if (!panel) return;
      const r = panel.getBoundingClientRect();
      panel.style.setProperty("--mx", `${e.clientX - r.left}px`);
      panel.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    return () => el.removeEventListener("pointermove", onMove);
  }, [editing]);

  // Everything on the page that can hold a comment, in page order, with the name it goes by in the list of all comments.
  const items: CommentItem[] = [
    { target: "headline", section: "Opening", label: "Headline" },
    { target: "note", section: "Opening", label: "Note under the headline" },
    ...data.phases.map((p) => ({ target: `summary:${p.id}`, section: "Opening", label: `${p.name} summary` })),
    ...data.phases.flatMap((p) => [
      { target: `phase:${p.id}`, section: p.name, label: "Section" },
      ...p.decisions
        .filter((d) => d.content && (editing || (!d.content.excluded && d.content.call)))
        .flatMap((d) => [
          { target: d.id, section: p.name, label: d.title },
          { target: `${d.id}:rule`, section: p.name, label: `${d.title} · Rule` },
          { target: `${d.id}:proof`, section: p.name, label: `${d.title} · Proof` },
          { target: `${d.id}:quote`, section: p.name, label: `${d.title} · Quote` },
        ]),
    ]),
    { target: "never", section: t.never_title, label: "Section" },
    ...data.never.map((n) => ({ target: neverTarget(n.title), section: t.never_title, label: n.title })),
  ];
  const commenting = Boolean(comments && (comments.mode || comments.active));

  // React owns the class list, so "dx-js" (added above) has to be part of it once comments can change it.
  const scripted = useSyncExternalStore(noSubscribe, () => true, () => false);

  return (
    <ReadContext.Provider value={mode}>
    <CommentsProvider value={comments}>
    <div ref={root} className={`dx${scripted ? " dx-js" : ""}${editing ? " dx-edit" : ""}${disco ? " dx-disco" : ""}${nav && !editing ? " dx-has-nav" : ""}${comments && nav ? " dx-can-comment" : ""}${commenting ? " dx-commenting" : ""}`}>
      {nav && !editing && (
        <DecisionsNav
          chapters={data.phases
            .filter((p) => p.decisions.some((d) => d.content && !d.content.excluded && d.content.call))
            .map((p) => ({ id: p.id, order: p.order, label: p.name }))}
          branded={disco}
          title={data.brand}
          logoUrl={logoUrl}
          pdf={pdf}
          mode={mode}
          onMode={setMode}
        />
      )}
      <div className="dx-top" id="top">
      {disco && (
        <div className="dx-glows" aria-hidden="true">
          <div className="dx-glow-t" />
          <div className="dx-glow-b" />
        </div>
      )}
      {!editing && (
        // The masthead of the PDF's cover: who it is for, and what it is. Hidden on screen.
        <div className="dx-cover-mast" aria-hidden="true">
          <span className="dx-cover-brand">
            {disco && <LogoMark className="dx-nav-logo" />}
            {disco && logoUrl && <span className="dx-nav-sep" />}
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="" className="dx-nav-client" />
            ) : (
              !disco && <span className="dx-nav-title">{data.brand}</span>
            )}
          </span>
          <span className="dx-cover-tag">{t.tag}</span>
        </div>
      )}
      <header className="dx-hero">
        <p className="dx-eyebrow dx-rise" style={{ animationDelay: "0ms" }}>
          {line("eyebrow", "The line above the headline", "", true)}
        </p>
        <h1 className="dx-headline dx-rise" style={{ animationDelay: "90ms" }}>
          {!editing && data.headline.includes(":") ? (
            <span className="dx-text">
              {data.headline.slice(0, data.headline.indexOf(":") + 1)} <span className="dx-hl-accent">{data.headline.slice(data.headline.indexOf(":") + 1).trim()}</span>
            </span>
          ) : (
            <Field value={data.headline} editable={editing} onChange={(v) => editor?.onHeadline(v)} onBlur={() => editor?.onCommit("overview")} center placeholder="The headline" />
          )}
          {disco && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/brand/emoji/arrow_3.png" alt="" aria-hidden="true" draggable={false} className="dx-arrow-emoji" />
          )}
        </h1>
        <CommentSlot target="headline" label="the headline" />
        {(editing || t.note) && (
          <p className="dx-pill dx-rise" style={{ animationDelay: "200ms" }}>
            {line("note", "A note under the headline (blank hides it)", "", true)}
          </p>
        )}
        {t.note && <CommentSlot target="note" label="the note under the headline" />}
      </header>

      <Flow data={data} editing={editing} editor={editor} linked={new Set(data.phases.filter((p) => p.decisions.some((d) => d.content && !d.content.excluded && d.content.call)).map((p) => p.id))} />
      </div>

      {data.phases.map((phase) => {
        const shown = editing ? phase.decisions : phase.decisions.filter((d) => d.content && !d.content.excluded && d.content.call);
        if (shown.length === 0) return null;
        return (
          <section key={phase.id} className="dx-phase" id={phase.id} aria-labelledby={`${phase.id}-t`}>
            <div className="dx-phase-in">
              <div className="dx-side">
                <h2 id={`${phase.id}-t`} className="dx-display dx-phase-title">
                  <span>{phase.order}.</span>
                  <span>{line(`name:${phase.id}`, "Section name")}</span>
                </h2>
                {(editing || phase.blurb) && <p className="dx-phase-blurb">{line(`blurb:${phase.id}`, "The question under the title (blank hides it)")}</p>}
                <CommentSlot target={`phase:${phase.id}`} label={phase.name} />
              </div>
              <div className="dx-list">
                {shown.map((d) => (
                  <Decision key={d.id} d={d} editor={editor} text={t} />
                ))}
              </div>
            </div>
          </section>
        );
      })}

      {(data.never.length > 0 || editing) && (
        <section className="dx-never" aria-labelledby="never-t">
          <div className="dx-never-box">
            <div className="dx-side">
              <h2 id="never-t" className="dx-display dx-phase-title">
                {line("never_title", "Never Do title")}
              </h2>
              {(editing || t.never_blurb) && <p className="dx-phase-blurb">{line("never_blurb", "The line under it (blank hides it)")}</p>}
              <CommentSlot target="never" label={t.never_title} />
            </div>
            <ul className="dx-never-list">
              {data.never.map((n, i) => (
                <li key={i} className="dx-never-item">
                  <svg className="dx-never-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="7.5" stroke="currentColor" />
                    <path d="M5.5 5.5l5 5m0-5l-5 5" stroke="currentColor" strokeLinecap="round" />
                  </svg>
                  <div>
                    {editing ? (
                      <>
                        <Field value={n.title} editable onChange={(v) => editor?.onNever(i, { title: v })} onBlur={() => editor?.onCommit("overview")} className="dx-never-title" placeholder="What never to do" />
                        <Field value={n.reason} editable onChange={(v) => editor?.onNever(i, { reason: v })} onBlur={() => editor?.onCommit("overview")} className="dx-never-reason" placeholder="The evidence behind it" />
                        <button type="button" className="dx-link" onClick={() => editor?.onNeverRemove(i)}>
                          Remove
                        </button>
                      </>
                    ) : (
                      <p>
                        <strong>{n.title}</strong> <span className="dx-never-reason">{n.reason}</span>
                      </p>
                    )}
                    {n.title && <CommentSlot target={neverTarget(n.title)} label={n.title} />}
                  </div>
                </li>
              ))}
              {editing && (
                <li className="dx-never-item">
                  <span />
                  <button type="button" className="dx-link" onClick={() => editor?.onNeverAdd()}>
                    Add a line
                  </button>
                </li>
              )}
            </ul>
          </div>
        </section>
      )}

      {(nav || editing) && (
        <section className="dx-close" aria-labelledby="close-t">
          <div className="dx-close-card">
            <p className="dx-eyebrow">{t.eyebrow}</p>
            <h2 id="close-t" className="dx-display dx-close-title">
              {line("close_title", "Closing title", "", true)}
            </h2>
            {(editing || t.close_text) && <p className="dx-close-text">{line("close_text", "Closing line (blank hides it)", "", true)}</p>}
            {editing && (
              // Wording with no place of its own on this page.
              <div className="dx-close-extra">
                <label>
                  <span>Brand name (menu and PDF cover)</span>
                  {line("brand", "Brand name", "", true)}
                </label>
                <label>
                  <span>PDF cover tag</span>
                  {line("tag", "PDF cover tag", "", true)}
                </label>
              </div>
            )}
            {!editing && <div className="dx-close-actions">
              <button type="button" className="dx-close-btn dx-close-primary" onClick={pdf.download} disabled={pdf.busy}>
                {pdf.label}
              </button>
              <a href="#top" className="dx-close-btn" onClick={(e) => scrollToId(e, "top")}>
                Back to top
              </a>
            </div>}
          </div>
        </section>
      )}
      {!editing && (
        // On the client's page and at the end of the PDF.
        <footer className="dx-built">
          <a href="https://www.studioruffle.com/" target="_blank" rel="noopener">
            Built by Studio Ruffle
          </a>
        </footer>
      )}

      <LooseComments known={new Set(items.map((i) => i.target))} />
      <CommentBar items={items} />
    </div>
    </CommentsProvider>
    </ReadContext.Provider>
  );
}

const neverTarget = (title: string) => `never:${title.slice(0, 180)}`;

// --- the map of the four phases ------------------------------------------

function Flow({ data, editing, editor, linked }: { data: ViewData; editing: boolean; editor?: EditorApi; linked: ReadonlySet<PhaseId> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -35% 0px", threshold: 0 } // starts once the map reaches the upper two thirds of the screen, so it is watched
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const [a, b, c, d] = data.phases;
  // The build order: 1, +, 2, +, 3, the stems, the bar, then 4 (delays in seconds).
  const at = (s: number) => ({ "--d": `${s}s` }) as React.CSSProperties;
  const boxAt = [0, 0.4, 0.8];

  // On the client page each box is a link that glides down to its own section.
  const goTo = (e: React.MouseEvent, id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };
  const shell = (p: ViewPhase, className: string, style: React.CSSProperties, children: React.ReactNode) =>
    editing || !linked.has(p.id) ? (
      <div className={className} style={style}>
        {children}
      </div>
    ) : (
      <a href={`#${p.id}`} className={`${className} dx-box-link`} style={style} aria-label={`${p.name}: go to this section`} onClick={(e) => goTo(e, p.id)}>
        {children}
        <svg className="dx-box-go" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 3v10M3.5 8.8L8 13.2l4.5-4.4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    );
  const comments = useCommentsContext();
  // A box is a link, so its comment button sits beside it in a wrapper, not inside.
  const withComment = (p: ViewPhase, node: React.ReactNode) =>
    comments ? (
      <div className="dx-c-wrap">
        {node}
        <CommentSlot target={`summary:${p.id}`} label={`the ${p.name} summary`} place="box" />
      </div>
    ) : (
      node
    );
  const box = (p: ViewPhase, i: number) =>
    withComment(p, shell(
      p,
      "dx-box",
      at(boxAt[i]),
      <>
        <h2 className="dx-display dx-box-title">
          <span>{p.order}.</span>
          <span><Field value={p.name} editable={editing} onChange={(v) => editor?.onText(`name:${p.id}`, v)} onBlur={() => editor?.onCommit("overview")} placeholder="Section name" /></span>
        </h2>
        <Field value={p.summary} editable={editing} onChange={(v) => editor?.onSummary(p.id, v)} onBlur={() => editor?.onCommit("overview")} className="dx-box-text" placeholder="Summary" />
      </>
    ));
  const join = (i: number) => (
    <div className="dx-join" aria-hidden="true">
      <i className="dx-join-line" style={at(0.25 + i * 0.4)} />
      <i className="dx-plus" style={at(0.45 + i * 0.4)} />
    </div>
  );

  return (
    <div ref={ref} className={`dx-flow${seen ? " dx-in" : ""}`}>
      <div className="dx-flow-row">
        {a && box(a, 0)}
        {join(0)}
        {b && box(b, 1)}
        {join(1)}
        {c && box(c, 2)}
      </div>
      <div className="dx-conn" aria-hidden="true">
        <i className="dx-v dx-v1" style={at(1.2)} />
        <i className="dx-v dx-vt" style={at(1.2)} />
        <i className="dx-v dx-v3" style={at(1.2)} />
        <i className="dx-hl" style={at(1.45)} />
        <i className="dx-hr" style={at(1.45)} />
        <i className="dx-v dx-vc" style={at(1.75)} />
        <svg className="dx-arrow" style={at(1.95)} width="15" height="15" viewBox="0 0 15 15" fill="none">
          <circle cx="7.5" cy="7.5" r="7" stroke="currentColor" />
          <path d="M4.8 6.4l2.7 2.9 2.7-2.9" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {d &&
        withComment(d, shell(
          d,
          "dx-box dx-box4",
          at(2.05),
          <>
            <h2 className="dx-display dx-box-title">
              <span>{d.order}.</span>
              <span><Field value={d.name} editable={editing} onChange={(v) => editor?.onText(`name:${d.id}`, v)} onBlur={() => editor?.onCommit("overview")} placeholder="Section name" /></span>
            </h2>
            <Field value={d.summary} editable={editing} onChange={(v) => editor?.onSummary(d.id, v)} onBlur={() => editor?.onCommit("overview")} className="dx-box-text" placeholder="Summary" />
          </>
        ))}
    </div>
  );
}

// --- one decision ---------------------------------------------------------

function Decision({ d, editor, text }: { d: ViewDecision; editor?: EditorApi; text: Record<string, string> }) {
  const editing = Boolean(editor);
  const c = d.content;
  const busy = editor?.busy.has(d.id) ?? false;
  const [instruction, setInstruction] = useState("");
  const set = (patch: Partial<DecisionContent>) => editor?.onDecision(d.id, patch);
  const commit = () => editor?.onCommit(d.id);
  const title = <Field value={d.title} editable={editing} onChange={(v) => editor?.onText(`title:${d.id}`, v)} onBlur={() => editor?.onCommit("overview")} placeholder="Title" />;
  // Rule and Proof are the same two words on every decision, so one edit renames them all.
  const rename = (key: string) => editor && ((v: string) => editor.onText(key, v));

  if (!c) {
    // Only the editor ever sees a decision that hasn't been written.
    return (
      <article className="dx-decision" data-active="true">
        <div className="dx-d-main">
          <h3 className="dx-display dx-d-label">{title}</h3>
          <p className="dx-call dx-waiting">
            {busy || d.status === "generating" ? "Writing…" : d.status === "error" ? d.error || "This one didn't write." : "Not written yet."}
          </p>
        </div>
        {editor && (
          <div className="dx-bar">
            <button type="button" className="dx-btn" disabled={busy} onClick={() => editor.onRewrite(d.id, "")}>
              Write it
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <article className={`dx-decision${c.excluded ? " dx-hidden" : ""}${busy ? " dx-busy" : ""}`} data-active="true">
      <div className="dx-d-main">
        <h3 className="dx-display dx-d-label">{title}</h3>
        <Field value={c.call} editable={editing} onChange={(v) => set({ call: v })} onBlur={commit} className="dx-call" placeholder="The call" />
      </div>
      <CommentSlot target={d.id} label={d.title} place="corner" />
      <Disclosure label={text.rule_label} onLabel={rename("rule_label")} onLabelDone={() => editor?.onCommit("overview")} forceOpen={editing} target={`${d.id}:rule`} about={`the ${d.title} rule`}>
        <Field value={c.rule} editable={editing} onChange={(v) => set({ rule: v })} onBlur={commit} className="dx-body" placeholder="The rule" />
      </Disclosure>
      <Disclosure label={text.proof_label} onLabel={rename("proof_label")} onLabelDone={() => editor?.onCommit("overview")} forceOpen={editing} target={`${d.id}:proof`} about={`the ${d.title} proof`} holds={`${d.id}:quote`}>
        <Field value={c.proof} editable={editing} onChange={(v) => set({ proof: v })} onBlur={commit} className="dx-body" placeholder="The proof" />
        {(c.quote || editing) && (
          <figure className="dx-quote-wrap">
            <span className="dx-qmark" aria-hidden="true">
              &ldquo;
            </span>
            {editing ? (
              <Field value={c.quote?.text ?? ""} editable onChange={(v) => editor?.onQuote(d.id, v)} onBlur={commit} className="dx-quote" placeholder="A quote (optional)" />
            ) : (
              c.quote && <blockquote className="dx-quote">{c.quote.text}</blockquote>
            )}
            {c.quote && <CommentSlot target={`${d.id}:quote`} label={`the ${d.title} quote`} />}
          </figure>
        )}
      </Disclosure>
      {editor && (
        <div className="dx-bar">
          <input
            type="text"
            className="dx-bar-input"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Say what to change, or leave blank for a fresh try"
            aria-label={`Instruction for ${d.title}`}
          />
          <button
            type="button"
            className="dx-btn"
            disabled={busy}
            onClick={() => {
              editor.onRewrite(d.id, instruction);
              setInstruction("");
            }}
          >
            {busy ? "Writing…" : "Rewrite"}
          </button>
          <label className="dx-check">
            <input type="checkbox" checked={Boolean(c.excluded)} onChange={(e) => { set({ excluded: e.target.checked || undefined }); editor.onCommit(d.id); }} />
            Hide from client
          </label>
          {d.status === "error" && d.error && <span className="dx-err">{d.error}</span>}
        </div>
      )}
    </article>
  );
}

// A Rule or Proof row that opens smoothly under its decision.
function Disclosure({ label, onLabel, onLabelDone, children, forceOpen, target, about, holds }: { onLabel?: (v: string) => void; onLabelDone?: () => void; label: string; children: React.ReactNode; forceOpen?: boolean; target: string; about: string; holds?: string }) {
  // A thread on something inside the row (its quote) holds the row open.
  const held = useCommentsContext()?.active === holds && Boolean(holds);
  const mode = useContext(ReadContext);
  // "flipped" is whether this row differs from what the reading mode says; it resets whenever the mode changes.
  const [flipped, setFlipped] = useState(false);
  const [seenMode, setSeenMode] = useState(mode);
  if (seenMode !== mode) {
    setSeenMode(mode);
    setFlipped(false);
  }
  const id = useId();
  const isOpen = forceOpen || held || (mode === "read") !== flipped;
  return (
    <div className="dx-disc" data-open={isOpen}>
      {onLabel ? (
        <div className="dx-disc-btn">
          <input className="dx-label-input" value={label} onChange={(e) => onLabel(e.target.value)} onBlur={onLabelDone} aria-label="Name of this row (changes every one)" size={Math.max(4, label.length + 1)} />
        </div>
      ) : (
        <button type="button" className="dx-disc-btn" aria-expanded={isOpen} aria-controls={id} onClick={() => setFlipped((f) => !f)} disabled={forceOpen}>
          <span>{label}</span>
          <span className="dx-disc-icon" aria-hidden="true" />
        </button>
      )}
      <div id={id} role="region" aria-label={label} className="dx-disc-body" inert={!isOpen}>
        <div>
          <div className="dx-disc-text">{children}</div>
        </div>
      </div>
      <CommentSlot target={target} label={about} place="disc" />
    </div>
  );
}

// --- text that is plain on the client page and a textarea in the editor ---

function Field({
  value,
  editable,
  onChange,
  onBlur,
  className = "",
  center,
  placeholder,
}: {
  value: string;
  editable: boolean;
  onChange?: (v: string) => void;
  onBlur?: () => void;
  className?: string;
  center?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  });
  if (!editable) return <span className={`dx-text ${className}`}>{value}</span>;
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => onChange?.(e.target.value)}
      onBlur={onBlur}
      className={`dx-input ${className}${center ? " dx-center" : ""}`}
    />
  );
}
