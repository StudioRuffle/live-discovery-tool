"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

// Motion and reading controls for the shared strategy page. Everything here
// is screen-only: print and "reduce motion" show the plain, finished page.

type Mode = "skim" | "read";
const ReadingContext = createContext<{ mode: Mode; setMode: (m: Mode) => void }>({ mode: "skim", setMode: () => {} });

export function ReadingProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("skim");
  return <ReadingContext.Provider value={{ mode, setMode }}>{children}</ReadingContext.Provider>;
}

// Skim shows only the headlines. Read opens every summary and quote.
export function ModeToggle() {
  const { mode, setMode } = useContext(ReadingContext);
  const btn = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={`rounded-xl px-3.5 py-1 text-sm font-medium transition ${mode === m ? "bg-brand text-ink" : "text-(color:--fg55) hover:text-(color:--fg)"}`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Reading mode" className="flex shrink-0 items-center rounded-xl border border-(--cardline) p-0.5">
      {btn("skim", "Skim")}
      {btn("read", "Read")}
    </div>
  );
}

// A section's summary, quote and proof points. Hidden while skimming, with a
// small button to open just that section. Print always shows the summary.
export function SectionDetail({ children }: { children: React.ReactNode }) {
  const { mode } = useContext(ReadingContext);
  const [open, setOpen] = useState(false);
  const shown = mode === "read" || open;
  return (
    <div className="flex flex-col gap-4">
      {mode === "skim" && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="no-print flex w-fit items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-brand transition hover:opacity-80"
        >
          <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-md border border-brand">
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
              <path d="M1.5 5h7" />
              {!open && <path d="M5 1.5v7" />}
            </svg>
          </span>
          {open ? "Show less" : "Read more"}
        </button>
      )}
      <div className="det" data-open={shown}>
        <div>{children}</div>
      </div>
    </div>
  );
}

// Fades and lifts an element in as it scrolls into view. Elements already on
// screen when the page loads are left alone.
export function Reveal({
  as = "div",
  className = "",
  delay = 0,
  children,
}: {
  as?: "div" | "article" | "li";
  className?: string;
  delay?: number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.classList.add("reveal");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add("in");
          io.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -6% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const style = delay ? { transitionDelay: `${delay}ms` } : undefined;
  if (as === "article")
    return (
      <article ref={ref as React.Ref<HTMLElement>} className={className} style={style}>
        {children}
      </article>
    );
  if (as === "li")
    return (
      <li ref={ref as React.Ref<HTMLLIElement>} className={className} style={style}>
        {children}
      </li>
    );
  return (
    <div ref={ref as React.Ref<HTMLDivElement>} className={className} style={style}>
      {children}
    </div>
  );
}

// A thin line across the top showing how far through the page you are.
export function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      if (bar.current) bar.current.style.transform = `scaleX(${p})`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div aria-hidden className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]">
      <div ref={bar} className="h-full origin-left scale-x-0 bg-brand" />
    </div>
  );
}

type Chapter = { id: string; order: number; label: string };

// Which chapter is on screen, for highlighting in the menus.
function useActiveChapter(chapters: Chapter[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const sections = chapters.map((c) => document.getElementById(c.id)).filter((el): el is HTMLElement => Boolean(el));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" }
    );
    sections.forEach((s) => io.observe(s));
    const onScroll = () => {
      if (window.scrollY < 300) setActive(null);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, [chapters]);
  return active;
}

// The chapter links in the top bar (tablet and desktop), with the chapter you're reading highlighted.
export function ChapterLinks({ chapters }: { chapters: Chapter[] }) {
  const active = useActiveChapter(chapters);
  return (
    <ul className="hidden min-w-0 items-center gap-1 text-sm md:flex sm:gap-2">
      {chapters.map((c) => (
        <li key={c.id}>
          <a
            href={`#${c.id}`}
            aria-current={active === c.id ? "true" : undefined}
            className={`whitespace-nowrap rounded-xl px-3 py-1.5 transition ${active === c.id ? "bg-(--hover) text-(color:--fg)" : "text-(color:--fg55) hover:bg-(--hover) hover:text-(color:--fg)"}`}
          >
            <span className="hidden text-brand sm:inline">{c.order} </span>
            {c.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

// The phone menu: a hamburger button that opens the chapters, the Skim / Read
// switch and the PDF download.
export function MobileMenu({ chapters }: { chapters: Chapter[] }) {
  const [open, setOpen] = useState(false);
  const active = useActiveChapter(chapters);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        className="grid h-10 w-10 place-items-center rounded-xl border border-(--cardline) text-(color:--fg) transition hover:bg-(--hover)"
      >
        <span aria-hidden className="relative block h-3 w-5">
          <span className={`absolute left-0 h-[2px] w-5 rounded bg-current transition-all duration-300 ${open ? "top-[5px] rotate-45" : "top-0"}`} />
          <span className={`absolute left-0 h-[2px] w-5 rounded bg-current transition-all duration-300 ${open ? "top-[5px] -rotate-45" : "top-[10px]"}`} />
        </span>
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-x-0 bottom-0 top-[3.25rem] z-30 bg-black/50" />
          <div id="mobile-menu" className="menu-in absolute inset-x-0 top-full z-40 border-b border-(--hair) bg-(--bg) px-5 pb-6 pt-3 shadow-2xl">
            <ul className="flex flex-col">
              {chapters.map((c) => (
                <li key={c.id} className="border-b border-(--hair) last:border-0">
                  <a
                    href={`#${c.id}`}
                    onClick={() => setOpen(false)}
                    aria-current={active === c.id ? "true" : undefined}
                    className={`flex items-baseline gap-4 py-3.5 transition ${active === c.id ? "text-(color:--fg)" : "text-(color:--fg80)"}`}
                  >
                    <span className="font-display text-2xl text-brand">{c.order}</span>
                    <span className="font-display text-xl">{c.label}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-(--hair) pt-4">
              <span className="text-sm text-(color:--fg55)">Reading</span>
              <ModeToggle />
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                // Let the menu close before the print dialog opens.
                setTimeout(() => window.print(), 120);
              }}
              className="mt-4 w-full rounded-xl border border-(--cardline) px-4 py-2.5 text-sm font-semibold text-(color:--fg) transition hover:bg-(--hover)"
            >
              Download PDF
            </button>
          </div>
        </>
      )}
    </div>
  );
}
