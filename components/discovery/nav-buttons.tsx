import { ArrowIcon } from "./arrow-icon";

// The Back/Next footer shared by every step type - both buttons are the
// same fixed shape per Figma: Back is an outline/ghost pill (line-colored
// border, arrow before text), Next is solid brand fill (arrow after text).
// Extracted once so flows can't drift apart. `onNext`/`nextLabel` are
// optional - the 6 non-question exercise types embed their own type-specific
// submit button inline (a forced-choice pair grid, a ranking list, ...), so
// they render this in Back-only mode just to get a consistent way back to
// the previous item/phase intro, without a redundant second Next button.
// Back and Next are always the same fixed height; width follows the label
// (with a shared minimum), so longer labels like "That's my answer" grow
// the button sideways instead of changing its height.
const buttonSize =
  "group flex h-14 min-w-44 items-center justify-between gap-6 rounded-2xl px-6 text-base font-normal whitespace-nowrap";

export function NavButtons({
  onBack,
  backHidden = false,
  backDisabled = false,
  onNext,
  nextDisabled = false,
  nextReady = true,
  nextLabel,
  onSkip,
  skipLabel = "Skip",
  skipDisabled = false,
  actionSlotRef,
}: {
  onBack?: () => void;
  backHidden?: boolean;
  backDisabled?: boolean;
  onNext?: () => void;
  nextDisabled?: boolean;
  // false = nothing to continue with yet: Next dims (but stays tappable, so
  // tapping it can still explain what's missing).
  nextReady?: boolean;
  nextLabel?: string;
  // A small ghost button shown directly beside Next - for a question
  // that's marked skippable, so anyone with nothing to add isn't stuck.
  onSkip?: () => void;
  skipLabel?: string;
  skipDisabled?: boolean;
  // Back-only footers can publish an empty slot on the right; an exercise's own
  // submit button portals into it (see footer-slot.tsx).
  actionSlotRef?: (el: HTMLElement | null) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      {/* Bleeds edge-to-edge of the enclosing Panel's `--pad` padding, same as DiscoveryHeader's rule. */}
      <div className="bleed-x h-px bg-white/10" />
      <div className="flex items-center justify-between gap-2 min-[360px]:gap-3">
        {backHidden ? (
          <span />
        ) : (
          <button
            type="button"
            onClick={() => onBack?.()}
            disabled={backDisabled}
            aria-label="Back"
            className={`glass h-14 rounded-2xl grid place-items-center shrink-0 text-white/85 hover:text-white disabled:opacity-30 motion-safe:active:scale-95 ${onSkip ? "w-12 min-[360px]:w-14" : "w-14"}`}
          >
            <ArrowIcon direction="left" />
          </button>
        )}
        <div className={`flex items-center gap-2 ${onSkip || actionSlotRef ? "min-w-0 flex-1 justify-end" : ""}`}>
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              disabled={skipDisabled}
              className="flex h-14 items-center justify-center px-2 text-sm font-semibold text-white/55 transition hover:text-white/80 disabled:opacity-30"
            >
              {skipLabel}
            </button>
          )}
          {actionSlotRef && !onNext && <div ref={actionSlotRef} className="flex min-w-0 flex-1 justify-end" />}
          {onNext && nextLabel && (
            <button
              type="button"
              onClick={onNext}
              disabled={nextDisabled}
              className={`${buttonSize} glass-btn disabled:opacity-50 ${nextReady ? "" : "glass-btn--idle"} ${onSkip ? "!min-w-0 flex-1 !gap-2 !px-3 min-[360px]:!gap-3 min-[360px]:!px-4" : ""}`}
            >
              {nextLabel}
              <ArrowIcon direction="right" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
