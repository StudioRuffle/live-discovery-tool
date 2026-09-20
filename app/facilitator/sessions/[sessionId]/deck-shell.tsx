"use client";

import { useEffect, useRef, useState } from "react";

// Shared Next/Prev + scroll-snap chrome for both Answers decks (workshop
// and questionnaire) - takes pre-rendered cards (each deck decides what a
// "card" is: one exercise's results panel, or one question's answers) and
// handles navigation. Buttons and scroll/swipe drive the same underlying
// mechanism (the scroll-snap container), not two separate implementations:
// a button click scrolls the container, and scrolling the container (touch,
// trackpad, or arrow keys) updates which card the buttons/label treat as
// current.
export function DeckShell({
  cards,
  labels,
}: {
  cards: React.ReactNode[];
  labels: string[];
}) {
  const [index, setIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  function goTo(i: number) {
    const clamped = Math.min(Math.max(i, 0), cards.length - 1);
    const el = containerRef.current?.children[clamped] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  }

  function handleScroll() {
    const el = containerRef.current;
    if (!el) return;
    const newIndex = Math.round(el.scrollLeft / el.clientWidth);
    setIndex((prev) => (prev === newIndex ? prev : newIndex));
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, cards.length]);

  if (cards.length === 0) {
    return <p className="text-white/50">Nothing here yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="rounded-xl border border-white/20 px-3 py-1.5 text-sm font-semibold text-white transition hover:border-white/40 disabled:opacity-30"
        >
          &larr; Prev
        </button>
        <span className="min-w-0 truncate text-center text-sm font-semibold text-white/60">
          {labels[index]} — {index + 1} of {cards.length}
        </span>
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          disabled={index === cards.length - 1}
          className="rounded-xl border border-white/20 px-3 py-1.5 text-sm font-semibold text-white transition hover:border-white/40 disabled:opacity-30"
        >
          Next &rarr;
        </button>
      </div>
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2"
      >
        {cards.map((card, i) => (
          <div key={i} className="w-full shrink-0 snap-start">
            {card}
          </div>
        ))}
      </div>
    </div>
  );
}
