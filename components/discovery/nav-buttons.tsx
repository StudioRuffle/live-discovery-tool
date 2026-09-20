import { ArrowIcon } from "./arrow-icon";

// The Back/Next footer shared by every step type - both buttons are the
// same fixed shape per Figma: Back is an outline/ghost pill (line-colored
// border, arrow before text), Next is solid brand fill (arrow after text).
// Extracted once so flows can't drift apart. `onNext`/`nextLabel` are
// optional - the 6 non-question exercise types embed their own type-specific
// submit button inline (a forced-choice pair grid, a ranking list, ...), so
// they render this in Back-only mode just to get a consistent way back to
// the previous item/phase intro, without a redundant second Next button.
export function NavButtons({
  onBack,
  backHidden = false,
  backDisabled = false,
  onNext,
  nextDisabled = false,
  nextLabel,
}: {
  onBack?: () => void;
  backHidden?: boolean;
  backDisabled?: boolean;
  onNext?: () => void;
  nextDisabled?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      {/* Bleeds edge-to-edge of the enclosing Panel's `p-8` padding, same as DiscoveryHeader's rule. */}
      <div className="-mx-8 h-px bg-line" />
      <div className="flex items-center justify-between gap-4">
        {backHidden ? (
          <span />
        ) : (
          <button
            type="button"
            onClick={() => onBack?.()}
            disabled={backDisabled}
            className="flex items-center gap-2.5 rounded-xl border border-line px-5 py-3 text-sm font-semibold text-white/85 transition hover:border-white/50 disabled:opacity-30"
          >
            <ArrowIcon direction="left" />
            Back
          </button>
        )}
        {onNext && nextLabel && (
          <button
            type="button"
            onClick={onNext}
            disabled={nextDisabled}
            className="flex items-center gap-3 rounded-xl bg-brand px-7 py-3.5 text-base font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            {nextLabel}
            <ArrowIcon direction="right" />
          </button>
        )}
      </div>
    </div>
  );
}
