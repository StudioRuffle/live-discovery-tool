// The thin long-line arrow used on Back/Next buttons throughout the
// client-facing flows, matching Figma exactly (a long horizontal stem with
// a small chevron head, not a unicode ←/→ glyph). `currentColor` so it
// always matches the button's own text color. Inside a `group` parent the
// stem lengthens and the head follows on hover - a small "go" cue that only
// plays for people who haven't asked for reduced motion.
export function ArrowIcon({ direction = "right" }: { direction?: "left" | "right" }) {
  return (
    <svg
      width="28"
      height="10"
      viewBox="0 0 110 15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`overflow-visible ${direction === "left" ? "rotate-180" : ""}`}
    >
      <path
        d="M0 7.5H107"
        className="origin-left [transform-box:fill-box] motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:group-hover:scale-x-[1.09]"
      />
      <path
        d="M107 7.5L100 1M107 7.5L100 14"
        className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:group-hover:translate-x-[10px]"
      />
    </svg>
  );
}
