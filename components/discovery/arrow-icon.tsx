// The thin long-line arrow used on Back/Next buttons throughout the
// client-facing flows, matching Figma exactly (a long horizontal stem with
// a small chevron head, not a unicode ←/→ glyph). `currentColor` so it
// always matches the button's own text color.
export function ArrowIcon({ direction = "right" }: { direction?: "left" | "right" }) {
  return (
    <svg
      width="28"
      height="10"
      viewBox="0 0 110 15"
      fill="none"
      aria-hidden="true"
      className={direction === "left" ? "rotate-180" : undefined}
    >
      <path
        d="M0 7.5H107M107 7.5L100 1M107 7.5L100 14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
