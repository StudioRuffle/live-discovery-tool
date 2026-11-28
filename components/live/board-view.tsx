"use client";

import { useState } from "react";
import type { PeopleRow } from "@/lib/live/people";
import type { ImageItem } from "@/lib/types";

// The moodboard on the room screen: the board itself, large, with how the room reacted beside it. One board
// (the usual case, a single 16:9 video or image) gets the screen; several share a grid, best-liked first.

function Media({ item, className, controls = true }: { item: ImageItem; className: string; controls?: boolean }) {
  return item.mediaType === "video" ? (
    <video key={item.url} src={item.url} autoPlay muted loop playsInline controls={controls} preload="auto" className={className} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- facilitator-uploaded board, no responsive sizing needed
    <img src={item.url} alt={item.label ?? ""} className={className} />
  );
}

export function BoardView({
  images,
  rows,
  upLabel,
  downLabel,
  renderPeople,
}: {
  images: ImageItem[];
  rows: PeopleRow[];
  upLabel: string;
  downLabel: string;
  renderPeople: (ids: string[]) => React.ReactNode;
}) {
  const stats = images.map((item) => {
    const mine = rows.filter((r) => (r.payload as { imageId?: string }).imageId === item.id);
    const up = mine.filter((r) => (r.payload as { reaction?: string }).reaction === "up");
    const down = mine.filter((r) => (r.payload as { reaction?: string }).reaction === "down");
    const notes = mine
      .map((r) => ({ id: r.attendeeId, text: String((r.payload as { note?: unknown }).note ?? "").trim(), reaction: (r.payload as { reaction?: string }).reaction }))
      .filter((n) => n.text);
    return { item, up: up.map((r) => r.attendeeId), down: down.map((r) => r.attendeeId), notes };
  });
  if (stats.length === 0) return <p className="text-center text-2xl text-white/40">Nothing to show yet.</p>;

  if (stats.length === 1) {
    const s = stats[0];
    const total = s.up.length + s.down.length;
    return (
      <div data-wide className="grid items-start gap-10 md:grid-cols-[1.9fr_1fr]">
        <div className="overflow-hidden rounded-3xl border border-white/15 bg-black">
          <Media item={s.item} className="aspect-video w-full object-contain" />
        </div>
        <div className="flex flex-col gap-6">
          {s.item.label && <p className="text-5xl font-light leading-tight text-white">{s.item.label}</p>}
          <div className="flex h-3 w-full gap-1 overflow-hidden rounded-full" aria-hidden="true">
            <div className="bg-brand transition-[flex-grow] duration-500" style={{ flexGrow: s.up.length, flexBasis: 0 }} />
            <div className="bg-cream transition-[flex-grow] duration-500" style={{ flexGrow: s.down.length, flexBasis: 0 }} />
          </div>
          {[
            { key: "up", label: upLabel, ids: s.up, tone: "text-brand" },
            { key: "down", label: downLabel, ids: s.down, tone: "text-cream" },
          ].map((side) => (
            <div key={side.key} className="flex flex-col gap-2">
              <p className="flex items-baseline gap-4">
                <span className={`text-7xl font-light leading-none tabular-nums ${side.tone}`}>{side.ids.length}</span>
                <span className="text-4xl leading-snug text-white">{side.label}</span>
              </p>
              {side.ids.length > 0 && renderPeople(side.ids)}
            </div>
          ))}
          {s.notes.length > 0 && (
            <ul className="flex flex-col gap-3 border-t border-white/10 pt-4 text-3xl leading-snug text-white/85">
              {s.notes.map((n) => (
                <li key={n.id}>&ldquo;{n.text}&rdquo;</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return <BoardGrid stats={stats} upLabel={upLabel} downLabel={downLabel} />;
}

type Stat = {
  item: ImageItem;
  up: string[];
  down: string[];
  notes: { id: string; text: string; reaction?: string }[];
};

const THUMB_COLS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

// Several boards: the one leading the room fills the screen with its title, tally and (on request)
// comments beside it; the others sit in a row underneath and tap up to take the big spot.
function BoardGrid({ stats, upLabel, downLabel }: { stats: Stat[]; upLabel: string; downLabel: string }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const ordered = [...stats].sort((a, b) => b.up.length - b.down.length - (a.up.length - a.down.length));
  const focus = ordered.find((s) => s.item.id === focusId) ?? ordered[0];
  const rest = ordered.filter((s) => s !== focus);
  const leading = focus === ordered[0] && focus.up.length - focus.down.length > 0;
  const titleOf = (s: Stat) => s.item.label?.trim() || `Moodboard ${stats.indexOf(s) + 1}`;
  const open = openIds.has(focus.item.id);
  const toggle = () =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(focus.item.id)) next.delete(focus.item.id);
      else next.add(focus.item.id);
      return next;
    });
  return (
    <div data-wide className="flex flex-col gap-8">
      <div className="grid items-start gap-10 lg:grid-cols-[1.9fr_1fr]">
        <div className={`overflow-hidden rounded-3xl border bg-black ${leading ? "border-brand/60 shadow-[0_0_60px_rgba(255,34,82,0.25)]" : "border-white/15"}`}>
          <Media item={focus.item} className="aspect-video w-full object-contain" />
        </div>
        <div className="flex flex-col gap-5">
          {leading && <p className="text-base font-semibold uppercase tracking-[0.18em] text-brand">Leading the room</p>}
          <p className="text-5xl font-light leading-tight text-white">{titleOf(focus)}</p>
          <div className="flex h-3 w-full gap-1 overflow-hidden rounded-full" aria-hidden="true">
            <div className="bg-brand transition-[flex-grow] duration-500" style={{ flexGrow: focus.up.length, flexBasis: 0 }} />
            <div className="bg-cream transition-[flex-grow] duration-500" style={{ flexGrow: focus.down.length, flexBasis: 0 }} />
          </div>
          {[
            { key: "up", label: upLabel, n: focus.up.length, tone: "text-brand" },
            { key: "down", label: downLabel, n: focus.down.length, tone: "text-cream" },
          ].map((side) => (
            <p key={side.key} className="flex items-baseline gap-4">
              <span className={`text-7xl font-light leading-none tabular-nums ${side.tone}`}>{side.n}</span>
              <span className="text-4xl leading-snug text-white">{side.label}</span>
            </p>
          ))}
          {focus.notes.length > 0 && (
            <div className="flex flex-col gap-4 border-t border-white/10 pt-5">
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                className="glass self-start rounded-xl px-6 py-3 text-2xl text-white/85 hover:text-white"
              >
                {open ? "Hide comments" : `Show comments (${focus.notes.length})`}
              </button>
              {open && (
                <ul className="flex flex-col gap-4 text-3xl leading-snug text-white/90">
                  {focus.notes.map((n) => (
                    <li key={n.id} className="flex gap-4">
                      <span aria-hidden="true" className={`mt-[0.6em] h-3 w-3 flex-none rounded-full ${n.reaction === "up" ? "bg-brand" : "bg-cream"}`} />
                      <span>&ldquo;{n.text}&rdquo;</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
      {rest.length > 0 && (
        <ul className={`grid gap-5 ${rest.length >= 4 ? "grid-cols-4" : THUMB_COLS[rest.length]}`}>
          {rest.map((s) => (
            <li key={s.item.id}>
              <button
                type="button"
                onClick={() => setFocusId(s.item.id)}
                aria-label={`Bring up ${titleOf(s)}`}
                className="flex w-full flex-col gap-3 overflow-hidden rounded-2xl border border-white/10 bg-black/20 p-3 text-left transition-colors hover:border-brand/50"
              >
                <Media item={s.item} controls={false} className="pointer-events-none aspect-video w-full rounded-xl bg-black object-contain" />
                <span className="flex items-baseline justify-between gap-3 px-1 text-xl">
                  <span className="truncate text-white/75">{titleOf(s)}</span>
                  <span className="whitespace-nowrap tabular-nums text-white">
                    <span className="text-brand">{s.up.length}</span> <span className="text-white/45">·</span> {s.down.length}
                    {s.notes.length > 0 && <span className="ml-3 text-white/45">{s.notes.length} comment{s.notes.length === 1 ? "" : "s"}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
