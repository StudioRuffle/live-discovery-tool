// A line of copy set as a collectable card, in the same frame as the scorecard:
// a core-red rim that dips to a deeper red and back, a deep maroon body with a faint sheen, a small header line, and
// the line itself set large in the display face straight onto the card. Used wherever
// the room is choosing which line goes on the poster, so a sentence reads as the
// thing it might become. `size="sm"` is a grid tile; "md" the card in someone's hand;
// "lg" the chosen one on the big screen.

type Size = "sm" | "md" | "lg";

function stepFor(size: Size, length: number): string {
  if (size === "lg") return length > 70 ? "text-5xl" : length > 44 ? "text-6xl" : "text-7xl";
  return length > 56 ? "text-xs" : length > 36 ? "text-sm" : "text-base";
}

// The card in someone's hand scales its lettering with its own width (container
// query units), so the type fills the card the same way on a phone and a laptop.
function handSize(length: number): string {
  return `${length > 56 ? 12 : length > 36 ? 14.5 : 18}cqw`;
}

export function PosterCard({
  text,
  size = "md",
  className = "",
  label,
  counter,
  tone,
  onTap,
  chosen = false,
  quiet = false,
}: {
  text: string;
  size?: Size;
  className?: string;
  // The small caps line top left, and the figure top right (a position, a score).
  label?: string;
  counter?: string;
  // A one-word tone of voice (e.g. "Playful"), set small along the foot of the card.
  tone?: string;
  // Makes the lettered panel tappable (to flick to the next line).
  onTap?: () => void;
  // The one the viewer has picked: the card's glow warms up.
  chosen?: boolean;
  // No glow, for a card that is one of many and shouldn't compete with the one in focus.
  quiet?: boolean;
}) {
  const small = size === "sm";
  const glow = quiet ? "" : chosen ? "shadow-[0_0_64px_rgba(255,34,82,0.62)]" : "shadow-[0_0_44px_rgba(255,34,82,0.32)]";
  const outer = small ? "rounded-2xl p-[1.5px]" : `rounded-[30px] p-[2.5px] transition-shadow duration-500 motion-reduce:transition-none ${glow}`;
  const inner = small ? "rounded-[14px] px-2 pb-2 pt-2" : "rounded-[28px] px-4 pb-4 pt-5";
  const panel = small ? "px-2" : "px-4";
  const lettering = (
    <p
      className={`font-display text-balance text-center leading-[1.05] text-white ${size === "md" ? "" : stepFor(size, text.length)}`}
      style={size === "md" ? { fontSize: handSize(text.length) } : undefined}
    >
      {text}
    </p>
  );
  const panelClass = `flex flex-1 items-center justify-center ${panel}`;
  const radius = small ? "rounded-2xl" : "rounded-[30px]";
  return (
    <div style={{ containerType: "inline-size" }} className={`relative aspect-[3/4] w-full ${outer} ${className}`}>
      {/* The rim is drawn on its own layer and masked to just the edge, so the body can be see-through without the rim colour showing behind it. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${radius}`}
        style={{
          padding: small ? 1.5 : 2.5,
          background: "conic-gradient(from 210deg, #ff2252, #9c0f33, #ff4d73, #9c0f33, #ff2252, #9c0f33, #ff2252)",
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      <div className={`relative flex h-full flex-col gap-3 overflow-hidden bg-[linear-gradient(165deg,rgba(122,14,44,0.5)_0%,rgba(75,8,32,0.4)_45%,rgba(43,4,18,0.34)_100%)] backdrop-blur-md ${inner}`}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_34%,rgba(255,255,255,0.035)_48%,transparent_62%)]" />
        {(label || counter) && (
          <div className={`relative flex items-baseline gap-3 px-1 ${label ? "justify-between" : "justify-center"}`}>
            {label && <span className="text-[0.7rem] font-medium uppercase tracking-[0.2em] text-white/55">{label}</span>}
            <span className="font-display text-xl leading-none tabular-nums text-[#ff5577]">{counter}</span>
          </div>
        )}
        {onTap ? (
          <button type="button" onClick={onTap} className={`relative text-center ${panelClass}`}>
            {lettering}
          </button>
        ) : (
          <div className={`relative ${panelClass}`}>{lettering}</div>
        )}
        {tone && (
          <p className={`relative text-center font-medium uppercase text-[#ff8aa3] ${small ? "text-[0.5rem] tracking-[0.16em]" : "text-[0.7rem] tracking-[0.22em]"}`}>{tone}</p>
        )}
      </div>
    </div>
  );
}
