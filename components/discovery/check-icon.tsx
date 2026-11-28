// The brand tick: one thin, round-capped stroke, the same line weight and
// softness as ArrowIcon, instead of the unicode ✓ glyph (whose shape and
// weight change with whatever font the device falls back to). Sizes with the
// surrounding text by default (1em), so it can sit inline in a sentence, or
// pass a className like "h-4 w-4" to size it explicitly. `currentColor`, so
// it takes the colour of whatever it sits in.
export function CheckIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`inline-block h-[1.05em] w-[1.05em] shrink-0 align-[-0.08em] ${className}`}
    >
      <path d="M3 8.6l3.1 3.1L13 4.6" />
    </svg>
  );
}

// The matching cross, for the wrong / not-this half of a right/wrong pair.
export function CrossIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className={`inline-block h-[1.05em] w-[1.05em] shrink-0 align-[-0.08em] ${className}`}
    >
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}
