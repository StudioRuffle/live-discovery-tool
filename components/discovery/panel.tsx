// The inset rounded card every client-facing screen's content sits inside,
// per Figma - fill is `--color-panel`, a distinct richer maroon from the
// page's `--color-ink` behind it. Padding is left to the caller since
// different screens (Welcome vs a mid-phase question) need different
// internal spacing.
export function Panel({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`panel-glass rounded-[28px] ${className}`}>{children}</div>;
}
