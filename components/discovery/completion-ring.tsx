// The finish screen's centrepiece: a ring that draws itself round the
// emoji and then fades away, plus a one-off burst of brand emoji drifting up
// behind it. Both are decorative (aria-hidden) and, for reduced motion, the
// ring simply shows complete (it doesn't fade) and the burst never appears.
const RADIUS = 84;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const PIECES = [
  { src: "/brand/emoji/heart_3.png", left: "6%", top: "62%", dx: -34, rot: -18, d: 500 },
  { src: "/brand/emoji/rocket_3.png", left: "86%", top: "58%", dx: 30, rot: 16, d: 650 },
  { src: "/brand/emoji/speech-bubble_3.png", left: "18%", top: "78%", dx: -16, rot: 10, d: 800 },
  { src: "/brand/emoji/magnifying-glass_3.png", left: "76%", top: "80%", dx: 20, rot: -12, d: 950 },
  { src: "/brand/emoji/Thumbs_Up_Update.png", left: "44%", top: "88%", dx: 4, rot: 8, d: 1100 },
];

export function CompletionRing({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mb-2 flex h-52 w-52 items-center justify-center">
      <svg viewBox="0 0 200 200" className="ring-fade absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="currentColor" strokeWidth="3" className="text-white/15" />
        <circle
          cx="100"
          cy="100"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          className="ring-fill text-brand"
          style={{ "--ring-len": CIRCUMFERENCE } as React.CSSProperties}
        />
      </svg>
      {children}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {PIECES.map((p) => (
          // eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset
          <img
            key={p.src}
            src={p.src}
            alt=""
            draggable={false}
            className="party-piece party-rise absolute h-9 w-9 object-contain"
            style={
              { left: p.left, top: p.top, "--dx": `${p.dx}px`, "--rot": `${p.rot}deg`, "--d": `${p.d}ms` } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
