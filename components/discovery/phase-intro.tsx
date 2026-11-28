import type { Phase } from "@/lib/phases";

// One interstitial screen shown as its own numbered step ahead of a
// phase's first question/exercise - centered emoji, "Phase N of 4" eyebrow,
// display title, intro paragraph. Shared by the questionnaire and Workshop
// flows, both of which walk the same 4 fixed phases.
export function PhaseIntro({
  phase,
  completed,
  stats,
  large = false,
}: {
  phase: Phase;
  // Much bigger type and artwork, centred on the screen - used by the facilitator's present mode.
  large?: boolean;
  // e.g. "6 questions · about 6 minutes"
  stats?: string;
  // Shown from the second phase on: a small "the last phase is done" beat
  // ahead of the new one, so the four phases feel like progress.
  completed?: { phaseLabel: string; answered: number; total: number };
}) {
  const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;
  return (
    <div className="flex flex-1 flex-col items-center text-center">
      {/* Weighted spacers (1:3) instead of `justify-center`'s even 1:1 split -
          halves the gap above the icon (between it and the persistent
          header's phase caption) relative to the gap left below the body,
          without changing the total free space this step fills. */}
      <div className={large ? "flex-1" : "flex-[1]"} />
      {completed && (
        <div
          className="fade-up mb-3 flex items-center gap-2 rounded-lg border border-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/75"
          style={delay(0)}
        >
          <svg viewBox="0 0 16 16" className="draw-check h-4 w-4 text-brand" fill="none" aria-hidden="true">
            <path d="M3 8.6l3.1 3.1L13 4.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {completed.phaseLabel} done · {completed.answered} of {completed.total} answered
        </div>
      )}
      <div className="emoji-in" style={delay(0)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset, no responsive/remote sizing needed */}
        <img src={phase.emoji} alt="" className={`float object-contain ${large ? "h-[40vh] w-[40vh] max-h-[26rem] max-w-[26rem]" : "h-56 w-56"}`} />
      </div>
      <span
        className={`fade-up font-semibold uppercase text-brand ${large ? "mt-8 text-xl tracking-[0.24em]" : "mt-5 text-xs tracking-[0.16em]"}`}
        style={delay(180)}
      >
        Phase {phase.order} of 4
      </span>
      <h2 className={`fade-up font-display leading-tight ${large ? "mt-6 text-7xl sm:text-8xl" : "mt-5 text-4xl sm:text-5xl"}`} style={delay(260)}>
        {phase.label}
      </h2>
      <p className={`fade-up text-white/65 ${large ? "mt-8 max-w-3xl text-balance text-3xl leading-snug" : "mt-5 max-w-md"}`} style={delay(340)}>
        {phase.body}
      </p>
      {stats && (
        <p className="fade-up mt-4 text-sm font-semibold text-white/55" style={delay(420)}>
          {stats}
        </p>
      )}
      <div className={large ? "flex-1" : "flex-[3]"} />
    </div>
  );
}
