"use client";

import { useEffect, useRef, useState } from "react";
import { usePresent } from "@/components/live/present";
import { setExerciseReveal } from "@/app/facilitator/actions";
import { PhaseIntro } from "@/components/discovery/phase-intro";
import type { Phase } from "@/lib/phases";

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
  phases,
  bare,
  holdsBefore,
  holdsAtEnd,
}: {
  cards: React.ReactNode[];
  labels: string[];
  // Cards that are evidence or agreement steps. They carry their own names
  // switch and have no live results, so the shared controls are hidden there.
  bare?: boolean[];
  // Each card's phase, so present mode can show the phase title screens.
  phases?: (Phase | undefined)[];
  // Hold screens (phones only) that wait for each card: they release when Present moves onto that card.
  holdsBefore?: string[][];
  // Holds after the last card: released when Present reaches the closing screen.
  holdsAtEnd?: string[];
}) {
  const [index, setIndex] = useState(0);
  const { present, setPresent, names, setNames, liveResults, setLiveResults } = usePresent();
  // In present mode the controls fade away while the mouse is still.
  const [controlsOn, setControlsOn] = useState(true);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  // The scroll-snap row is a flex container with every card laid out side
  // by side, so left to its own auto height it sizes to the *tallest*
  // card in the whole deck (a big results table, say), even while a much
  // shorter one is the only thing actually in view - the rest of that
  // height just sits there as dead space below the visible card, which is
  // what read as "a huge gap before the next discovery's section" on a
  // deck whose current card happened to be short. Pinning the container's
  // height to just the current card's measured height fixes that.
  const [height, setHeight] = useState<number>();

  // Present mode swaps items in place with a plain fade out, swap, fade in -
  // one item on screen at a time, so nothing can overlap or half-render -
  // instead of sliding the whole deck sideways, which is dizzying on a big screen.
  const [fading, setFading] = useState(false);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    },
    []
  );

  // The phase title screen currently on show (present mode), if any. It sits
  // in front of the first item of a new phase; Next moves on to that item.
  const [title, setTitle] = useState<Phase | null>(null);
  // The closing thank-you screen after the last item (present mode).
  const [ended, setEnded] = useState(false);

  // Fade out, change what's on screen, fade back in. A change already in
  // progress? Ignore, so quick double-clicks can't skip anything.
  function swap(change: () => void) {
    if (fadeTimer.current) return;
    setFading(true);
    fadeTimer.current = setTimeout(() => {
      change();
      setFading(false);
      fadeTimer.current = null;
    }, 200);
  }

  // Phones waiting on a hold screen are let go as the deck moves on past it.
  function releaseHolds(ids: string[] | undefined) {
    ids?.forEach((id) => {
      setExerciseReveal(id, true).catch(() => {});
    });
  }

  function nextStep() {
    if (ended) return;
    if (title) return swap(() => setTitle(null));

    const target = Math.min(index + 1, cards.length - 1);
    if (target === index) {
      releaseHolds(holdsAtEnd);
      return swap(() => setEnded(true));
    }
    releaseHolds(holdsBefore?.[target]);
    const nextPhase = phases?.[target];
    const changed = !!nextPhase && nextPhase.id !== phases?.[index]?.id;
    swap(() => {
      setIndex(target);
      if (changed) setTitle(nextPhase);
    });
  }

  function prevStep() {
    // Going back skips the title screens.
    if (ended) return swap(() => setEnded(false));
    if (index === 0) return;
    const target = index - 1;
    swap(() => {
      setTitle(null);
      setIndex(target);
    });
  }

  // Starting to present at the first item of a phase opens on that phase's title.
  useEffect(() => {
    if (!present) {
      const clear = setTimeout(() => {
        setTitle(null);
        setEnded(false);
      }, 0);
      return () => clearTimeout(clear);
    }
    releaseHolds(holdsBefore?.[index]);
    const open = setTimeout(() => {
      const p = phases?.[index];
      if (p && (index === 0 || phases?.[index - 1]?.id !== p.id)) setTitle(p);
    }, 0);
    return () => clearTimeout(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present]);

  function goTo(i: number) {
    const clamped = Math.min(Math.max(i, 0), cards.length - 1);
    if (present) {
      if (clamped > index) nextStep();
      else if (clamped < index) prevStep();
      return;
    }
    const el = containerRef.current?.children[clamped] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  }

  function handleScroll() {
    const el = containerRef.current;
    if (!el || present) return;
    // Clamped - the gaps between cards (`gap-4` below) mean the container's
    // scrollable width isn't an exact multiple of `clientWidth`, so a fast
    // swipe/scroll past the last card can push this raw division to
    // `cards.length` (one past the last real index). Unclamped, that broke
    // both Prev/Next (neither read as "at the end" so both stayed enabled)
    // and got the deck permanently stuck one past the last card.
    const raw = Math.round(el.scrollLeft / el.clientWidth);
    const newIndex = Math.min(Math.max(raw, 0), cards.length - 1);
    setIndex((prev) => (prev === newIndex ? prev : newIndex));
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (present) {
        if (e.key === "ArrowRight") nextStep();
        if (e.key === "ArrowLeft") prevStep();
        return;
      }
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, cards.length, present, title]);

  // Re-measures the current card whenever it changes size, not just when
  // `index` changes - most cards are results panels that poll and render
  // "0 responses" on first paint, then grow once real data arrives.
  useEffect(() => {
    const el = cardRefs.current[index];
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.height;
      if (measured) setHeight(measured);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [index]);

  // In present mode, shrink the current item just enough to fit above the
  // control bar (tall ones like the map would otherwise run underneath it).
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  // A card can ask for the full screen width (the moodboards do, so the videos can be big).
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!present) return;
    const el = cardRefs.current[index];
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      setWide(!!el.querySelector("[data-wide]"));
      const natural = el.getBoundingClientRect().height / zoomRef.current;
      if (!natural) return;
      const next = Math.round(Math.min(1, Math.max(0.4, (window.innerHeight - 260) / natural)) * 100) / 100;
      if (Math.abs(next - zoomRef.current) >= 0.01) {
        zoomRef.current = next;
        setZoom(next);
      }
    };
    const first = setTimeout(fit, 0);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      clearTimeout(first);
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [present, index]);
  useEffect(() => {
    if (present) return;
    zoomRef.current = 1;
    const reset = setTimeout(() => setZoom(1), 0);
    return () => clearTimeout(reset);
  }, [present]);

  function wake() {
    setControlsOn(true);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setControlsOn(false), 2500);
  }
  useEffect(() => {
    if (!present) return;
    const first = setTimeout(wake, 0);
    return () => {
      clearTimeout(first);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [present]);

  // Changing size on entering/leaving present mode - re-pin the row to the card.
  useEffect(() => {
    const el = containerRef.current?.children[index] as HTMLElement | undefined;
    el?.scrollIntoView({ inline: "start", block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present]);

  if (cards.length === 0) {
    return <p className="text-white/50">Nothing here yet.</p>;
  }

  return (
    <div
      data-present={present ? "true" : "false"}
      onMouseMove={present ? wake : undefined}
      onClick={present ? wake : undefined}
      className={
        present
          ? "group fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-ink px-[8vw] pb-32 pt-24 text-white"
          : "group flex flex-col gap-3"
      }
    >
      {present && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[110] flex justify-center gap-2" aria-hidden>
          {cards.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? "w-8 bg-brand" : "w-1.5 bg-white/25"}`} />
          ))}
        </div>
      )}
      {present && (
        <div
          className={`fixed bottom-5 left-1/2 z-[110] flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-white/10 bg-black/50 px-3 py-2 text-sm backdrop-blur transition-opacity duration-500 ${controlsOn ? "opacity-100" : "pointer-events-none opacity-0"}`}
        >
          <button type="button" onClick={prevStep} disabled={index === 0 && !ended} className="rounded-xl px-4 py-1.5 font-semibold hover:bg-white/10 disabled:opacity-30">
            &larr; Prev
          </button>
          <span className="px-2 text-white/60">
            {ended ? "The end" : title ? `Phase ${title.order} of 4` : `${index + 1} / ${cards.length}`}
          </span>
          <button type="button" onClick={nextStep} disabled={ended} className="rounded-xl px-4 py-1.5 font-semibold hover:bg-white/10 disabled:opacity-30">
            Next &rarr;
          </button>
          {!bare?.[index] && <span className="mx-1 h-5 w-px bg-white/15" />}
          {!bare?.[index] && (
          <button type="button" onClick={() => setNames(!names)} aria-pressed={names} className={`rounded-xl px-4 py-1.5 font-semibold ${names ? "glass-btn" : "text-white/70 hover:bg-white/10"}`}>
            {names ? "Names on" : "Names off"}
          </button>
          )}
          {!bare?.[index] && (
          <button
            type="button"
            onClick={() => setLiveResults(!liveResults)}
            aria-pressed={liveResults}
            title="Show answers as they arrive, without waiting for a reveal"
            className={`rounded-xl px-4 py-1.5 font-semibold ${liveResults ? "glass-btn" : "text-white/70 hover:bg-white/10"}`}
          >
            {liveResults ? "Live results" : "Hold results"}
          </button>
          )}
          <button type="button" onClick={() => setPresent(false)} className="rounded-xl px-4 py-1.5 font-semibold text-white/80 hover:bg-white/10">
            Exit
          </button>
        </div>
      )}
      <div className={present ? "hidden" : "flex items-center justify-between gap-3"}>
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="rounded-xl glass px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-30"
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
          className="rounded-xl glass px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-30"
        >
          Next &rarr;
        </button>
      </div>
      {present && ended && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center" style={{ opacity: fading ? 0 : 1, transition: "opacity 200ms ease-in-out" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset */}
          <img src="/brand/emoji/heart-eyes_3.png" alt="" className="float h-[36vh] max-h-[24rem] w-auto object-contain" />
          <h2 className="fade-up font-display text-7xl leading-tight text-brand sm:text-8xl">Thank you</h2>
          <p className="fade-up max-w-3xl text-balance text-3xl leading-snug text-white/70">That&apos;s everything for today.</p>
        </div>
      )}
      {present && title && (
        <div
          key={title.id}
          className="flex flex-1 flex-col"
          style={{ opacity: fading ? 0 : 1, transition: "opacity 200ms ease-in-out" }}
        >
          <PhaseIntro phase={title} large />
        </div>
      )}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        style={{ ...(height ? { height } : {}), ...(present && zoom < 1 ? { zoom } : {}), ...(present ? { opacity: fading ? 0 : 1, transition: "opacity 200ms ease-in-out" } : {}) }}
        className={`${present ? `${title || ended ? "hidden " : ""}mx-auto my-auto grid w-full ${wide ? "max-w-[110rem]" : "max-w-5xl"} overflow-hidden` : "flex snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"} transition-[height] duration-200 ease-out`}
      >
        {cards.map((card, i) => (
          <div
            key={i}
            ref={(el) => {
              cardRefs.current[i] = el;
            }}
            className={
              present
                ? `w-full self-start [grid-area:1/1] ${i === index ? "" : "pointer-events-none invisible"}`
                : "w-full shrink-0 snap-start self-start"
            }
          >
            {card}
          </div>
        ))}
      </div>
    </div>
  );
}
