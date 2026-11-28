"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// A thumbnail that opens the full, uncropped image in a full-screen view.
// In the view: pinch (or scroll) to zoom, drag to move around when zoomed,
// double-tap to zoom in and out, and swipe down (when not zoomed) to close.
// Escape, the backdrop and the close button also close it.
export function ImageLightbox({
  src,
  caption,
  className = "aspect-square w-full rounded-lg",
  thumbnail,
}: {
  src: string;
  caption?: string;
  // Sizes the thumbnail (the image always fills it, cropped to cover).
  className?: string;
  // Custom thumbnail content in place of the default plain cropped <img> -
  // e.g. one with its own fade-in-on-load animation. Still opens the same
  // full-screen view on tap.
  thumbnail?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="View larger"
        className={`block cursor-zoom-in overflow-hidden ${className}`}
      >
        {thumbnail ?? (
          // eslint-disable-next-line @next/next/no-img-element -- attendee-uploaded Storage URL, not a static asset
          <img src={src} alt="" className="h-full w-full object-cover" />
        )}
      </button>
      {open &&
        // Portalled straight to <body> - a plain `fixed inset-0` would otherwise be
        // scoped to the nearest ancestor with its own transform (e.g. a slide-in
        // step animation), which turns "fill the screen" into "fill that box".
        createPortal(<FullScreenImage src={src} caption={caption} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

const MAX_SCALE = 4;

function FullScreenImage({ src, caption, onClose }: { src: string; caption?: string; onClose: () => void }) {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  // How far the image is being pulled down to dismiss it (only when not zoomed).
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; scale: number } | null>(null);
  const lastTap = useRef(0);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    // A soft fade in, skipped for reduced motion.
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      overlayRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    }
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(1, s));
  const reset = () => setView({ scale: 1, x: 0, y: 0 });

  function onPointerDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale };
    }
    setDragging(true);
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const scale = clampScale((Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist) * pinch.current.scale);
      setView((v) => (scale === 1 ? { scale, x: 0, y: 0 } : { ...v, scale }));
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (view.scale > 1) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    else setPull((p) => Math.max(0, p + dy));
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
    if (pointers.current.size === 0) {
      setDragging(false);
      if (view.scale === 1 && pull > 90) onClose();
      else setPull(0);
      // A quick second tap toggles zoom.
      const now = Date.now();
      if (view.scale === 1 && pull < 6 && now - lastTap.current < 300) setView({ scale: 2.5, x: 0, y: 0 });
      else if (view.scale > 1 && now - lastTap.current < 300) reset();
      lastTap.current = now;
    }
  }
  function onWheel(e: React.WheelEvent) {
    const scale = clampScale(view.scale * (e.deltaY < 0 ? 1.12 : 0.89));
    setView(scale === 1 ? { scale, x: 0, y: 0 } : { ...view, scale });
  }

  const fade = Math.max(0.35, 1 - pull / 320);
  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={caption || "Image"}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-4"
      style={{ backgroundColor: `rgb(0 0 0 / ${0.92 * fade})` }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="glass absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-xl text-white"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div
        className="flex min-h-0 w-full flex-1 touch-none items-center justify-center overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onClick={(e) => {
          // Tapping the empty backdrop (not the image) closes.
          if (e.target === e.currentTarget && view.scale === 1) onClose();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- attendee-uploaded Storage URL, not a static asset */}
        <img
          src={src}
          alt=""
          draggable={false}
          className="max-h-full max-w-full select-none rounded-xl object-contain"
          style={{
            transform: `translate(${view.x}px, ${view.y + pull}px) scale(${view.scale})`,
            transition: dragging ? "none" : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />
      </div>
      {caption && <p className="max-w-2xl text-center text-base text-white/80">{caption}</p>}
      <p className="pb-1 text-center text-xs text-white/45">Pinch to zoom. Swipe down to close.</p>
    </div>
  );
}
