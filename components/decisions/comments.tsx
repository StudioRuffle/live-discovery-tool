"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { MAX_AUTHOR, MAX_BODY, type StrategyComment } from "@/lib/brand/comments";
import "./comments.css";

// Comments on the strategy page. The client's link and the team's draft page
// share these pieces; what differs is what the "actions" passed in can do.
// The client reads and adds. The team also replies, resolves and deletes.

type Result = { ok: boolean; comment?: StrategyComment; error?: string };

export interface CommentActions {
  list(): Promise<StrategyComment[] | null>;
  add(target: string, body: string, author: string): Promise<Result>;
  resolve?(ids: string[], resolved: boolean): Promise<{ ok: boolean; error?: string }>;
  remove?(id: string): Promise<{ ok: boolean; error?: string }>;
  archive?(): Promise<{ ok: boolean; error?: string; ids?: string[]; archived?: StrategyComment[] }>;
}

export interface CommentsApi {
  team: boolean;
  comments: StrategyComment[];
  archived: StrategyComment[]; // cleared off the page; the team can still read them
  setArchived(list: StrategyComment[]): void;
  openCount: number;
  mode: boolean;
  setMode(on: boolean): void;
  active: string | null; // the item whose thread is showing
  setActive(target: string | null): void;
  actions: CommentActions;
  update(fn: (list: StrategyComment[]) => StrategyComment[]): void;
}

const Context = createContext<CommentsApi | null>(null);
export const CommentsProvider = Context.Provider;
export const useCommentsContext = () => useContext(Context);

export function useComments(initial: StrategyComment[] | null | undefined, actions: CommentActions | null, team: boolean, initialArchived: StrategyComment[] = []): CommentsApi | null {
  const [archived, setArchived] = useState(initialArchived);
  const [comments, setComments] = useState<StrategyComment[]>(initial ?? []);
  const [mode, setModeState] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  // Pick up what the other side has written when the tab is looked at again.
  const enabled = Boolean(initial && actions);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      latest.current?.list().then((list) => list && setComments(list)).catch(() => {});
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [enabled]);

  if (!initial || !actions) return null;
  return {
    team,
    comments,
    archived,
    setArchived,
    openCount: comments.filter((c) => !c.resolvedAt && !c.fromTeam).length,
    mode,
    setMode: (on) => {
      setModeState(on);
      if (!on) setActive(null);
    },
    active,
    setActive,
    actions,
    update: setComments,
  };
}

const NAME_KEY = "dx-comment-name";

function when(iso: string) {
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

// The marker (or "+ Comment" button) for one item, and its thread when open.
// "corner" sits on the item's top right, "box" on a map box, "disc" at the end
// of a Rule or Proof row; "inline" sits where it is placed.
export function CommentSlot({ target, label, place = "inline" }: { target: string; label: string; place?: "corner" | "box" | "disc" | "inline" }) {
  const api = useCommentsContext();
  const button = useRef<HTMLButtonElement>(null);
  if (!api) return null;
  const mine = api.comments.filter((c) => c.target === target);
  const open = mine.filter((c) => !c.resolvedAt && !c.fromTeam).length;
  const showing = api.active === target;
  // Outside comment mode the page stays clean apart from items that have been commented on.
  if (!api.mode && !showing && mine.length === 0) return null;

  const close = () => {
    api.setActive(null);
    button.current?.focus();
  };

  return (
    <div className={`dx-c dx-c-${place}`} data-comment-target={target} data-showing={showing}>
      <button
        ref={button}
        type="button"
        className={mine.length ? "dx-c-mark" : "dx-c-add"}
        data-done={mine.length > 0 && open === 0}
        aria-expanded={showing}
        aria-label={mine.length ? `${mine.length} ${mine.length === 1 ? "comment" : "comments"} on ${label}` : `Comment on ${label}`}
        onClick={() => api.setActive(showing ? null : target)}
      >
        {mine.length ? (open || mine.length) : "+ Comment"}
      </button>
      {showing && <Thread api={api} target={target} label={label} comments={mine} onClose={close} />}
    </div>
  );
}

function Thread({ api, target, label, comments, onClose }: { api: CommentsApi; target: string; label: string; comments: StrategyComment[]; onClose(): void }) {
  const [body, setBody] = useState("");
  const [name, setName] = useState(() => {
    try {
      return window.localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openIds = comments.filter((c) => !c.resolvedAt).map((c) => c.id);
  const { team, actions } = api;

  async function run(work: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    try {
      const r = await work();
      if (!r.ok) setError(r.error ?? "That didn't save. Please try again.");
    } catch {
      setError("That didn't save. Check your connection and try again.");
    }
    setBusy(false);
  }

  const post = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !body.trim() || (!team && !name.trim())) return;
    void run(async () => {
      const r = await actions.add(target, body, name.trim());
      if (r.ok && r.comment) {
        const added = r.comment;
        api.update((list) => [...list, added]);
        setBody("");
        try {
          if (!team) window.localStorage.setItem(NAME_KEY, name.trim());
        } catch {}
      }
      return r;
    });
  };

  const resolve = (resolved: boolean) =>
    void run(async () => {
      const ids = resolved ? openIds : comments.map((c) => c.id);
      const r = await actions.resolve!(ids, resolved);
      if (r.ok) api.update((list) => list.map((c) => (ids.includes(c.id) ? { ...c, resolvedAt: resolved ? new Date().toISOString() : null } : c)));
      return r;
    });

  const remove = (id: string) => {
    if (!confirm("Delete this comment? It can't be brought back.")) return;
    void run(async () => {
      const r = await actions.remove!(id);
      if (r.ok) api.update((list) => list.filter((c) => c.id !== id));
      return r;
    });
  };

  return (
    <div className="dx-c-card" role="group" aria-label={`Comments on ${label}`} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      {comments.map((c) => (
        <div key={c.id} className="dx-c-item" data-done={Boolean(c.resolvedAt)}>
          <p className="dx-c-who">
            {c.author} · {when(c.createdAt)}
            {c.resolvedAt && " · Resolved"}
            {actions.remove && (
              <button type="button" className="dx-c-del" onClick={() => remove(c.id)}>
                Delete
              </button>
            )}
          </p>
          <p className="dx-c-body">{c.body}</p>
        </div>
      ))}
      <form onSubmit={post}>
        <textarea
          className="dx-c-in"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={MAX_BODY}
          rows={3}
          autoFocus={!team}
          aria-label={team ? `Reply about ${label}` : `Your comment on ${label}`}
          placeholder={team ? "Reply…" : "Add a comment or suggest a change…"}
        />
        {!team && <input className="dx-c-in dx-c-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_AUTHOR} aria-label="Your name" placeholder="Your name" autoComplete="name" />}
        {error && (
          <p className="dx-c-err" role="alert">
            {error}
          </p>
        )}
        <div className="dx-c-row">
          <button type="button" className="dx-c-link" onClick={onClose}>
            Close
          </button>
          {actions.resolve && comments.length > 0 && (
            <button type="button" className="dx-c-btn dx-c-ghost" disabled={busy} onClick={() => resolve(openIds.length > 0)}>
              {openIds.length > 0 ? "Mark resolved" : "Reopen"}
            </button>
          )}
          <button type="submit" className="dx-c-btn" disabled={busy || !body.trim() || (!team && !name.trim())}>
            {busy ? "Saving…" : team ? "Reply" : "Post comment"}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface CommentItem {
  target: string;
  section: string;
  label: string;
}

// Every comment in one place, in page order. Picking one goes to its item.
function AllComments({ api, items, onClose }: { api: CommentsApi; items: CommentItem[]; onClose(): void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);

  const known = new Set(items.map((i) => i.target));
  const gone = [...new Set(api.comments.map((c) => c.target).filter((t) => !known.has(t)))].map((t) => ({ target: t, section: "No longer on the page", label: t.replace(/^never:/, "") }));
  const rows = [...items, ...gone].map((item) => ({ ...item, comments: api.comments.filter((c) => c.target === item.target) })).filter((r) => r.comments.length);

  const go = (target: string) => {
    onClose();
    api.setActive(target);
    // After the thread (and any row holding it) has opened.
    setTimeout(() => {
      const el = [...document.querySelectorAll<HTMLElement>("[data-comment-target]")].find((e) => e.dataset.commentTarget === target);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      (el?.querySelector(".dx-c-card") ?? el)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    }, 350);
  };

  return (
    <aside className="dx-c-panel" role="dialog" aria-label="All comments" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="dx-c-panel-top">
        <p>All comments · {api.comments.length}</p>
        <button ref={close} type="button" className="dx-c-link" onClick={onClose}>
          Close
        </button>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.target}>
            <button type="button" className="dx-c-entry" onClick={() => go(r.target)}>
              <span className="dx-c-where">
                {r.section === r.label || r.label === "Section" ? r.section : `${r.section} · ${r.label}`}
              </span>
              {r.comments.map((c) => (
                <span key={c.id} className="dx-c-item" data-done={Boolean(c.resolvedAt)}>
                  <span className="dx-c-who">
                    {c.author} · {when(c.createdAt)}
                    {c.resolvedAt && " · Resolved"}
                  </span>
                  <span className="dx-c-body">{c.body}</span>
                </span>
              ))}
            </button>
          </li>
        ))}
        {api.team && api.archived.length > 0 && (
          <>
            <li className="dx-c-archive-title">Archived · {api.archived.length}</li>
            {api.archived.map((c) => (
              <li key={c.id} className="dx-c-entry dx-c-archived">
                <span className="dx-c-where">{items.find((i) => i.target === c.target)?.label.replace(/^Section$/, items.find((i) => i.target === c.target)!.section) ?? c.target}</span>
                <span className="dx-c-item" data-done="true">
                  <span className="dx-c-who">
                    {c.author} · {when(c.createdAt)}
                  </span>
                  <span className="dx-c-body">{c.body}</span>
                </span>
              </li>
            ))}
          </>
        )}
      </ul>
    </aside>
  );
}

// The bar along the foot: how to comment (client) or what is still open (team).
export function CommentBar({ items }: { items: CommentItem[] }) {
  const api = useCommentsContext();
  const [listing, setListing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const last = useRef<string | null>(null);
  if (!api) return null;
  const { team, mode, openCount, comments } = api;
  const archivedCount = team ? api.archived.length : 0;
  if (team ? comments.length === 0 && archivedCount === 0 : !mode) return null;

  const resolvedIds = comments.filter((c) => c.resolvedAt).map((c) => c.id);
  const archive = async () => {
    const n = resolvedIds.length;
    if (!confirm(`Archive ${n} resolved ${n === 1 ? "comment" : "comments"}? ${n === 1 ? "It comes off this page and the client's, and stays" : "They come off this page and the client's, and stay"} under "All comments".`)) return;
    setArchiving(true);
    try {
      const r = await api.actions.archive!();
      if (!r.ok) throw new Error(r.error);
      api.update((list) => list.filter((c) => !r.ids?.includes(c.id)));
      api.setArchived(r.archived ?? []);
      api.setActive(null);
    } catch {
      alert("Couldn't archive. Please try again.");
    }
    setArchiving(false);
  };

  const waiting = new Set(comments.filter((c) => !c.resolvedAt && !c.fromTeam).map((c) => c.target));

  // Steps through the items with open comments, in the order they sit on the page.
  const next = () => {
    const slots = [...document.querySelectorAll<HTMLElement>("[data-comment-target]")].filter((el) => waiting.has(el.dataset.commentTarget!));
    if (!slots.length) return;
    const at = slots.findIndex((el) => el.dataset.commentTarget === last.current);
    const el = slots[(at + 1) % slots.length];
    last.current = el.dataset.commentTarget!;
    api.setActive(last.current);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  };

  const all = comments.length + archivedCount > 0 && (
    <button type="button" className="dx-c-all" aria-expanded={listing} onClick={() => setListing(true)}>
      All comments
    </button>
  );

  return (
    <>
    {listing && <AllComments api={api} items={items} onClose={() => setListing(false)} />}
    <div className="dx-c-bar" role="status">
      {team ? (
        <>
          <span>
            {openCount} open {openCount === 1 ? "comment" : "comments"}
          </span>
          {all}
          {openCount > 0 && (
            <button type="button" onClick={next}>
              Next comment
            </button>
          )}
          {api.actions.archive && resolvedIds.length > 0 && (
            <button type="button" className="dx-c-all" onClick={archive} disabled={archiving}>
              {archiving ? "Archiving…" : `Archive resolved (${resolvedIds.length})`}
            </button>
          )}
        </>
      ) : (
        <>
          <span>Select “+ Comment” on any item</span>
          {all}
          <button type="button" onClick={() => api.setMode(false)}>
            Done
          </button>
        </>
      )}
    </div>
    </>
  );
}

// Comments whose item has since been reworded, hidden or removed. Team only.
export function LooseComments({ known }: { known: ReadonlySet<string> }) {
  const api = useCommentsContext();
  if (!api?.team) return null;
  const loose = [...new Set(api.comments.map((c) => c.target).filter((t) => !known.has(t)))];
  if (!loose.length) return null;
  return (
    <div className="dx-c-loose">
      <p className="dx-c-who">Comments on items no longer on the page</p>
      {loose.map((t) => (
        <CommentSlot key={t} target={t} label={t.replace(/^never:/, "")} />
      ))}
    </div>
  );
}
