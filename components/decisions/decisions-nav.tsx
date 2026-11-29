"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/logo";
import { useCommentsContext } from "./comments";
import type { Pdf } from "./use-pdf";

// The menu bar across the top of the client's strategy page, as on the earlier
// strategy site: the mark (or the brand's name), a link to each phase with the
// one being read highlighted, a Skim / Read switch, and the PDF download. On a
// phone the links, the switch and the download fold into a menu.

export type Chapter = { id: string; order: number; label: string };
export type ReadMode = "skim" | "read";

// Glides to a section (or the top), then keeps the address in step.
export function scrollToId(e: React.MouseEvent, id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  e.preventDefault();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", id === "top" ? location.pathname + location.search : `#${id}`);
}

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

// A thin line along the bar showing how far through the page you are.
function Progress() {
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
    <div aria-hidden="true" className="dx-progress">
      <div ref={bar} className="dx-progress-bar" />
    </div>
  );
}

function ModeSwitch({ mode, onMode }: { mode: ReadMode; onMode: (m: ReadMode) => void }) {
  return (
    <div role="group" aria-label="Reading mode" className="dx-mode">
      {(
        [
          ["skim", "Skim"],
          ["read", "Read"],
        ] as const
      ).map(([value, label]) => (
        <button key={value} type="button" onClick={() => onMode(value)} aria-pressed={mode === value} className="dx-mode-btn">
          {label}
        </button>
      ))}
    </div>
  );
}

export function DecisionsNav({
  chapters,
  branded,
  title,
  logoUrl,
  pdf,
  mode,
  onMode,
}: {
  chapters: Chapter[];
  branded: boolean;
  title: string;
  logoUrl?: string;
  pdf: Pdf;
  mode: ReadMode;
  onMode: (m: ReadMode) => void;
}) {
  const active = useActiveChapter(chapters);
  const comments = useCommentsContext();
  const count = comments?.comments.filter((c) => !c.resolvedAt && !c.fromTeam).length ?? 0;
  const commentLabel = count ? `Comments · ${count}` : "Comment";
  const [open, setOpen] = useState(false);
  const navEl = useRef<HTMLElement>(null);
  const links = useRef<HTMLUListElement>(null);
  const slider = useRef<HTMLLIElement>(null);

  // The bar tightens a little once you are past the opening.
  useEffect(() => {
    const el = navEl.current;
    if (!el) return;
    const update = () => {
      el.dataset.scrolled = window.scrollY > 120 ? "true" : "false";
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  // The highlight behind the chapter links glides to the one being read (set straight on the
  // element, so it never re-renders the page). The first time it appears it is placed, not slid.
  useLayoutEffect(() => {
    const ul = links.current;
    const pill = slider.current;
    if (!ul || !pill) return;
    const place = () => {
      const a = ul.querySelector<HTMLElement>('a[aria-current="true"]');
      if (!a || a.offsetWidth === 0) {
        pill.dataset.on = "false";
        return;
      }
      const wasOff = pill.dataset.on !== "true";
      if (wasOff) pill.style.transition = "none";
      pill.style.setProperty("--sx", `${a.offsetLeft}px`);
      pill.style.setProperty("--sy", `${a.offsetTop}px`);
      pill.style.setProperty("--sw", `${a.offsetWidth}px`);
      pill.style.setProperty("--sh", `${a.offsetHeight}px`);
      if (wasOff) {
        void pill.offsetWidth; // let the placement land before transitions come back
        pill.style.transition = "";
      }
      pill.dataset.on = "true";
    };
    place();
    window.addEventListener("resize", place);
    document.fonts?.ready.then(place);
    return () => window.removeEventListener("resize", place);
  }, [active, chapters]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <nav ref={navEl} className="dx-nav" aria-label="Strategy" data-scrolled="false">
      <div className="dx-nav-in">
        <a href="#top" aria-label="Back to the top" className="dx-nav-mark" onClick={(e) => scrollToId(e, "top")}>
          {branded && <LogoMark className="dx-nav-logo" />}
          {branded && logoUrl && <span className="dx-nav-sep" aria-hidden="true" />}
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={`${title} logo`} className="dx-nav-client" />
          ) : (
            !branded && <span className="dx-nav-title">{title}</span>
          )}
        </a>

        <ul ref={links} className="dx-nav-links">
          <li ref={slider} className="dx-nav-slider" aria-hidden="true" data-on="false" />
          {chapters.map((c) => (
            <li key={c.id}>
              <a href={`#${c.id}`} aria-current={active === c.id ? "true" : undefined} className="dx-nav-link" onClick={(e) => scrollToId(e, c.id)}>
                <span className="dx-nav-num">{c.order}</span> {c.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="dx-nav-actions">
          <ModeSwitch mode={mode} onMode={onMode} />
          {comments && (
            <button type="button" className="dx-pdf" aria-pressed={comments.mode} onClick={() => comments.setMode(!comments.mode)}>
              {commentLabel}
            </button>
          )}
          <button type="button" className="dx-pdf" onClick={pdf.download} disabled={pdf.busy}>
            {pdf.label}
          </button>
        </div>

        <button type="button" className="dx-burger" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="dx-menu" aria-label={open ? "Close menu" : "Open menu"}>
          <span aria-hidden="true" className="dx-burger-icon" data-open={open} />
        </button>
      </div>

      {open && (
        <>
          <button type="button" aria-label="Close menu" className="dx-menu-scrim" onClick={() => setOpen(false)} />
          <div id="dx-menu" className="dx-menu">
            <ul>
              {chapters.map((c) => (
                <li key={c.id}>
                  <a
                    href={`#${c.id}`}
                    aria-current={active === c.id ? "true" : undefined}
                    className="dx-menu-link"
                    onClick={(e) => {
                      setOpen(false);
                      scrollToId(e, c.id);
                    }}
                  >
                    <span className="dx-nav-num dx-display">{c.order}</span>
                    <span className="dx-display">{c.label}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="dx-menu-row">
              <span>Reading</span>
              <ModeSwitch mode={mode} onMode={onMode} />
            </div>
            {comments && (
              <button
                type="button"
                className="dx-pdf dx-pdf-wide"
                aria-pressed={comments.mode}
                onClick={() => {
                  setOpen(false);
                  comments.setMode(!comments.mode);
                }}
              >
                {commentLabel}
              </button>
            )}
            <button
              type="button"
              className="dx-pdf dx-pdf-wide"
              disabled={pdf.busy}
              // The menu stays open, so "Preparing" can be seen.
              onClick={pdf.download}
            >
              {pdf.label}
            </button>
          </div>
        </>
      )}
      <Progress />
    </nav>
  );
}
