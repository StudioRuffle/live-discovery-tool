"use client";

import { useEffect, useState } from "react";

// Wraps a block that appears after the attendee acts (a note box, a Continue
// button) so it grows open instead of snapping in and shoving everything
// below it. The animation itself is CSS (`.reveal` in globals.css, driven by
// @starting-style); this component only supplies the wrapper and, once the
// grow has finished, lifts the overflow clip so focus rings on the fields
// inside aren't cut off. `gap` is the parent flex container's gap in px, so
// the space that gap adds opens smoothly along with the block.
export function Reveal({ gap = 0, children }: { gap?: number; children: React.ReactNode }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="reveal" style={{ "--reveal-gap": `${gap}px` } as React.CSSProperties}>
      <div className={settled ? "reveal-inner reveal-settled" : "reveal-inner"}>{children}</div>
    </div>
  );
}
