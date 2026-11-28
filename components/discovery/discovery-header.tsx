import { PHASES, type Phase } from "@/lib/phases";

// Persistent header bar for both the questionnaire and Workshop flows, per
// Figma: sentence-case client name + step count (not uppercase/tracked - an
// earlier pass over-styled this), a hairline rule, a 4-segment progress
// indicator (one segment per fixed phase - only the *current* phase's
// segment lights up, it's not a cumulative fill - that lit segment then fills
// in as they move through the phase), and a persistent small
// "Phase N of 4 - Name" caption shown on every step once a phase is known,
// not just on phase-intro screens.
export function DiscoveryHeader({
  title,
  current,
  total,
  currentPhase,
  phaseFill = 1,
}: {
  title: string;
  current: number;
  total: number;
  currentPhase: Phase | null;
  // 0-1: how far through the current phase they are.
  phaseFill?: number;
}) {
  return (
    <div className="flex flex-col gap-5 pb-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm tracking-wide text-white/70">{title}</span>
        <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-white/70">
          <span className="hidden sm:inline">Question </span>
          <span key={current} className="fade-up inline-block" style={{ "--d": "0ms" } as React.CSSProperties}>
            {current}
          </span>{" "}
          of {total}
        </span>
      </div>
      {/* Bleeds edge-to-edge of the enclosing Panel, which always uses `--pad` - cancel that padding here rather than the header knowing its own width. */}
      <div className="bleed-x h-px bg-white/10" />
      <div
        className="flex gap-2"
        role="progressbar"
        aria-label="Progress through the questionnaire"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((((currentPhase ? currentPhase.order - 1 : 0) + phaseFill) / PHASES.length) * 100)}
        aria-valuetext={
          currentPhase
            ? `Phase ${currentPhase.order} of ${PHASES.length}, ${currentPhase.label}. Question ${current} of ${total}.`
            : `Question ${current} of ${total}.`
        }
      >
        {PHASES.map((phase) => (
          <div
            key={phase.id}
            className={`h-[3px] flex-1 overflow-hidden rounded-full transition-colors duration-500 ${
              currentPhase?.id === phase.id ? "bg-brand/35" : "bg-white/15"
            }`}
          >
            <div
              className="h-full rounded-full bg-brand shadow-[0_0_10px_rgb(255_34_82/0.8)] transition-[width] duration-700 ease-out motion-reduce:transition-none"
              style={{ width: currentPhase?.id === phase.id ? `${Math.round(phaseFill * 100)}%` : "0%" }}
            />
          </div>
        ))}
      </div>
      {currentPhase && (
        <p className="text-center text-xs font-bold uppercase tracking-wide text-brand">
          Phase {currentPhase.order} of {PHASES.length} - {currentPhase.label}
        </p>
      )}
    </div>
  );
}
