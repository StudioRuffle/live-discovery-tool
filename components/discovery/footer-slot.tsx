"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowIcon } from "./arrow-icon";

// Exercises with their own submit button (points, ranking, pairs and the rest)
// render it from inside their body, but it belongs in the footer on the same
// line as Back, exactly like the questions. The footer publishes an empty slot
// here; each exercise's FooterButton portals into it. The exercise components
// stay self-contained and the footer stays one consistent row.
export const FooterSlotContext = createContext<HTMLElement | null>(null);

// The same fixed shape as NavButtons' Continue. On very narrow phones it tightens
// so the arrow still fits beside Back.
export const footerButtonClass =
  "group flex h-14 min-w-0 items-center justify-between gap-3 rounded-2xl px-4 text-base font-normal whitespace-nowrap min-[360px]:min-w-44 min-[360px]:gap-6 min-[360px]:px-6";

export function FooterButton({
  onClick,
  disabled,
  idle = false,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  // Not ready yet: the same button, faded back, with a hint of what's left to do.
  idle?: boolean;
  children: ReactNode;
}) {
  const slot = useContext(FooterSlotContext);
  if (!slot) return null;
  return createPortal(
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${footerButtonClass} glass-btn disabled:opacity-50 ${
        idle ? "glass-btn--idle !shadow-none disabled:!opacity-100" : ""
      }`}
    >
      {children}
      <ArrowIcon direction="right" />
    </button>,
    slot
  );
}
