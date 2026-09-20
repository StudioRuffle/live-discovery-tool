import { PHASES, type Phase } from "@/lib/phases";

// Persistent header bar for both the questionnaire and Workshop flows, per
// Figma: sentence-case client name + step count (not uppercase/tracked - an
// earlier pass over-styled this), a hairline rule, a 4-segment progress
// indicator (one segment per fixed phase - only the *current* phase's
// segment lights up, it's not a cumulative fill), and a persistent small
// "Phase N of 4 - Name" caption shown on every step once a phase is known,
// not just on phase-intro screens.
export function DiscoveryHeader({
  clientName,
  discoveryName,
  current,
  total,
  currentPhase,
}: {
  clientName: string;
  discoveryName: string;
  current: number;
  total: number;
  currentPhase: Phase | null;
}) {
  return (
    <div className="flex flex-col gap-4 pb-6">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-white/70">
          {clientName ? `${clientName} - ${discoveryName}` : discoveryName}
        </span>
        <span className="text-sm tabular-nums text-white/70">
          Question {current} of {total}
        </span>
      </div>
      {/* Bleeds edge-to-edge of the enclosing Panel, which always uses `p-8` - cancel that padding here rather than the header knowing its own width. */}
      <div className="-mx-8 h-px bg-line" />
      <div className="flex gap-2">
        {PHASES.map((phase) => (
          <div
            key={phase.id}
            className={`h-[3px] flex-1 rounded-full transition-colors ${
              currentPhase?.id === phase.id ? "bg-brand" : "bg-white/15"
            }`}
          />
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
