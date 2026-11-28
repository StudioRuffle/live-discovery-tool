// The brand glow image (public/brand/hero-glow.webp) sits at the top of the
// page. Its edges are the same deep maroon as the page colour (#3F0315,
// `bg-ink`), and its lower edge is masked to transparent, so past the image
// the page simply continues in flat #3F0315 with no seam. Decorative.
// Shared by the questionnaire and Workshop flows.
//
// The box is capped at 2000px wide and 770px tall so it never stretches on very
// large screens; past that, flat #3F0315 takes over. The file itself is the
// full-resolution original (3984x1534, twice the box) so the grain stays crisp
// on retina screens. Never downsample it.
//
// On a phone the box is a fixed height so the image is scaled to the box's
// height rather than blown up to a tall screen; the image is nudged right so
// the corner logo sits on the darker left edge, and the gap fills with the page colour.
export function HeroGlow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-0 z-0 h-[460px] w-full max-w-[2000px] -translate-x-1/2 bg-[position:-20px_0%] bg-no-repeat md:h-[min(80vh,770px)] md:bg-[position:12%_0%]"
      style={{
        backgroundImage: "url(/brand/hero-glow.webp)",
        backgroundSize: "cover",
        // Fade the bottom into the page colour. The image's own left and right
        // edges are already the page colour, so past 2000px wide it just sits
        // on flat #3F0315 with no seam.
        maskImage: "linear-gradient(to bottom, #000 0%, #000 82%, rgba(0,0,0,0) 100%)",
        WebkitMaskImage: "linear-gradient(to bottom, #000 0%, #000 82%, rgba(0,0,0,0) 100%)",
      }}
    />
  );
}
