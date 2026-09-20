import type { Phase } from "@/lib/phases";

// One interstitial screen shown as its own numbered step ahead of a
// phase's first question/exercise - centered emoji, "Phase N of 4" eyebrow,
// display title, intro paragraph. Shared by the questionnaire and Workshop
// flows, both of which walk the same 4 fixed phases.
export function PhaseIntro({ phase }: { phase: Phase }) {
  return (
    <div className="flex flex-1 flex-col items-center text-center">
      {/* Weighted spacers (1:3) instead of `justify-center`'s even 1:1 split -
          halves the gap above the icon (between it and the persistent
          header's phase caption) relative to the gap left below the body,
          without changing the total free space this step fills. */}
      <div className="flex-[1]" />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset, no responsive/remote sizing needed */}
      <img src={phase.emoji} alt="" className="h-56 w-56 object-contain" />
      <span className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-brand">
        Phase {phase.order} of 4
      </span>
      <h2 className="mt-5 font-display text-4xl leading-tight sm:text-5xl">{phase.label}</h2>
      <p className="mt-5 max-w-md text-white/65">{phase.body}</p>
      <div className="flex-[3]" />
    </div>
  );
}
