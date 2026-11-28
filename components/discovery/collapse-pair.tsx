import { splitLabel } from "./option-label";

// The A-or-B selector: two big stacked options. Tapping one makes it grow to
// fill the space and fold the other down to a slim bar, so the choice is
// obvious at a glance but the other line stays readable (and tappable, to
// change your mind). Used by the pick-a-side pairs and by any two-option
// choice question.

export interface CollapsePairOption {
  key: string;
  label: string;
}

export function CollapsePair({
  options,
  selectedKey,
  onSelect,
  ariaLabel,
}: {
  options: CollapsePairOption[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`flex flex-col gap-3 transition-[height] duration-[600ms] ease-[cubic-bezier(0.3,0.8,0.3,1)] motion-reduce:transition-none ${selectedKey === null ? "h-[11rem]" : "h-[10rem]"}`}
      onKeyDown={(e) => {
        const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"];
        if (!keys.includes(e.key)) return;
        const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
        const at = radios.indexOf(document.activeElement as HTMLElement);
        if (at === -1) return;
        e.preventDefault();
        const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
        radios[(at + step + radios.length) % radios.length].focus();
      }}
    >
      {options.map((opt, i) => {
        const selected = selectedKey === opt.key;
        const folded = selectedKey !== null && !selected;
        const { title, detail } = splitLabel(opt.label);
        return (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (selectedKey === null && i === 0) ? 0 : -1}
            onClick={() => {
              // A tiny tick on phones that support it.
              if (!selected) navigator.vibrate?.(12);
              onSelect(opt.key);
            }}
            style={{ flexGrow: selected ? 4 : folded ? 0.3 : 1, flexBasis: 0 }}
            className={`flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-2xl border text-center tracking-tight transition-[flex-grow,background-color,border-color,color] duration-[600ms] ease-[cubic-bezier(0.3,0.8,0.3,1)] motion-reduce:transition-none ${
              selected ? "border-brand/70 bg-brand/10 px-6 py-4 text-white" : folded ? "glass min-h-16 px-6 py-1 text-white/55" : "glass px-6 py-4"
            }`}
          >
            {folded ? (
              <span className="line-clamp-2 block text-balance text-[1.25rem] font-light leading-[1.2]">{title}</span>
            ) : (
              <>
                <span
                  className={`block text-balance text-[1.25rem] leading-[1.2] ${selected ? "font-normal" : "font-light"}`}
                >
                  {title}
                </span>
                {detail && (
                  <span className={`mt-1.5 block text-balance font-normal leading-snug ${selected ? "text-white/80" : "text-white/60"} text-base`}>
                    {detail}
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
