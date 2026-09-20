// The brand grain/glow image (public/brand/hero-backdrop.jpg) sits at the
// top of the page; its lower half is masked to transparent so it dissolves
// into the flat #3F0315 (`bg-ink`) body below with no seam. Decorative.
// Shared by the questionnaire and Workshop flows - both dark, both need
// the same top-of-page treatment behind their WelcomeGate/PhaseIntro/
// question content.
export function HeroGlow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[72vh] max-h-[760px] min-h-[380px] bg-cover bg-top bg-no-repeat"
      style={{
        backgroundImage: "url(/brand/hero-backdrop.jpg)",
        maskImage: "linear-gradient(to bottom, #000 0%, #000 48%, rgba(0,0,0,0) 92%)",
        WebkitMaskImage: "linear-gradient(to bottom, #000 0%, #000 48%, rgba(0,0,0,0) 92%)",
      }}
    />
  );
}
