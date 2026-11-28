// The reaction icons: a tick in a circle for "yes, this is right" and a cross in a
// circle for "no". Outline SVGs that stay sharp at any size and take the colour of
// the text around them (`currentColor`). `filled` fades the circle to solid and
// turns the mark coral (e.g. once chosen).
// Sized by the caller via `className` (e.g. "h-6 w-6"); decorative, so the
// surrounding button/label carries the accessible text.
export function ReactionIcon({
  direction,
  className = "h-6 w-6",
  filled = false,
}: {
  direction: "up" | "down";
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="currentColor"
        fillOpacity={filled ? 1 : 0}
        className="transition-[fill-opacity] duration-200 motion-reduce:transition-none"
      />
      {/* The mark is drawn in the coral of the chosen button once the circle is solid
          white, so it still shows against the fill. */}
      <path
        d={direction === "up" ? "M7.5 12.5l3 3 6-6.5" : "M8.5 8.5l7 7M15.5 8.5l-7 7"}
        stroke={filled ? "#FF2252" : "currentColor"}
        strokeWidth="2"
        className="transition-[stroke] duration-200 motion-reduce:transition-none"
      />
    </svg>
  );
}
