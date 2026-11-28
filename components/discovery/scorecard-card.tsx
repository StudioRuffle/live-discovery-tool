import { splitLabel } from "./option-label";
import type { AllocationItem } from "@/lib/types";

// The scorecard is one trading-card-style object: a radar of the stats up top and a row
// per stat below. Phones drag the sliders on the card; the room screen shows the same
// card read-only, filled with everyone's average.

export function evenSplit(n: number, total: number): number[] {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

// Sets one stat to `next` and takes (or gives back) the difference from all the others,
// in proportion to what they hold, so the card always adds up to `total`. No stat goes
// past `cap`.
export function redistribute(values: number[], index: number, next: number, total: number, cap: number): number[] {
  const n = values.length;
  if (n < 2) return values;
  const v = Math.max(0, Math.min(Math.round(next), Math.min(cap, total)));
  const rest = total - v;
  const otherIdx = values.map((_, j) => j).filter((j) => j !== index);
  const current = otherIdx.map((j) => values[j]);
  const sum = current.reduce((a, b) => a + b, 0);
  let target = current.map((x) => (sum > 0 ? (x * rest) / sum : rest / otherIdx.length));
  // Water-fill: anything over the cap is held there and the surplus shared among the rest.
  for (let pass = 0; pass < n; pass++) {
    const over = target.filter((x) => x > cap).length;
    if (over === 0) break;
    const free = target.map((x) => x < cap);
    const fixed = target.reduce((s, x, k) => s + (x >= cap ? cap : 0), 0);
    const freeSum = target.reduce((s, x, k) => s + (free[k] ? x : 0), 0);
    const budget = rest - fixed;
    target = target.map((x, k) => (!free[k] ? cap : freeSum > 0 ? (x * budget) / freeSum : budget / Math.max(1, free.filter(Boolean).length)));
  }
  const floors = target.map((x) => Math.floor(x));
  let left = rest - floors.reduce((a, b) => a + b, 0);
  const order = target.map((x, k) => ({ k, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac);
  for (const { k } of order) {
    if (left <= 0) break;
    if (floors[k] < cap) {
      floors[k] += 1;
      left -= 1;
    }
  }
  const out = [...values];
  out[index] = v;
  otherIdx.forEach((j, k) => (out[j] = floors[k]));
  return out;
}

// Breaks a label onto at most two lines, at the space nearest the middle.
function wrapLabel(label: string): string[] {
  if (label.length <= 12 || !label.includes(" ")) return [label];
  const mid = label.length / 2;
  let best = -1;
  for (let i = 0; i < label.length; i++) if (label[i] === " " && (best === -1 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return [label.slice(0, best), label.slice(best + 1)];
}

// `compact` crops in tight and drops the labels, for small cards.
export function Radar({ labels, values, compact = false }: { labels: string[]; values: number[]; compact?: boolean }) {
  const n = labels.length;
  const cx = 150;
  const cy = 120;
  const R = 66;
  const cap = Math.max(20, Math.max(...values) * 1.2);
  const pt = (i: number, f: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f] as const;
  };
  const ring = (f: number) => Array.from({ length: n }, (_, i) => pt(i, f).join(",")).join(" ");
  const shape = values.map((v, i) => pt(i, Math.min(1, v / cap)).join(",")).join(" ");
  return (
    <svg viewBox={compact ? "74 48 152 144" : "0 0 300 244"} className={`mx-auto w-full ${compact ? "max-w-[220px]" : "max-w-[340px]"}`} role="img" aria-label="Radar chart of the scorecard">
      {[1 / 3, 2 / 3, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
      ))}
      {labels.map((_, i) => (
        <line key={i} x1={cx} y1={cy} x2={pt(i, 1)[0]} y2={pt(i, 1)[1]} stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
      ))}
      <polygon points={shape} fill="rgba(255,34,82,0.38)" stroke="#ff2252" strokeWidth="2" strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 8px rgba(255,34,82,0.6))" }} />
      {values.map((v, i) => {
        const [x, y] = pt(i, Math.min(1, v / cap));
        return <circle key={i} cx={x} cy={y} r="3.5" fill="#fff" stroke="#ff2252" strokeWidth="1.5" />;
      })}
      {!compact && labels.map((label, i) => {
        const [x, y] = pt(i, 1.24);
        const anchor = x < cx - 6 ? "end" : x > cx + 6 ? "start" : "middle";
        const lines = wrapLabel(label);
        // Labels above the centre grow upward, below it downward, so they never touch the shape.
        const first = y + (y < cy - 6 ? -(lines.length - 1) * 11 : 0) + 3;
        return (
          <text key={i} x={x} textAnchor={anchor} fontSize="10" fill="rgba(255,255,255,0.68)" style={{ letterSpacing: "0.02em" }}>
            {lines.map((line, k) => (
              <tspan key={k} x={x} y={first + k * 11}>
                {line}
              </tspan>
            ))}
          </text>
        );
      })}
    </svg>
  );
}

export function ScorecardCard({
  items,
  values,
  total,
  cap,
  name,
  edition,
  onChange,
  big = false,
}: {
  items: AllocationItem[];
  values: Record<string, number>;
  total: number;
  cap: number;
  name: string;
  edition?: string;
  // Present means the sliders are live; leave it off for a read-only card.
  onChange?: (index: number, points: number) => void;
  big?: boolean;
}) {
  const arr = items.map((i) => values[i.id] ?? 0);
  const titles = items.map((i) => splitLabel(i.label));
  const topIdx = arr.indexOf(Math.max(...arr));
  const editable = Boolean(onChange);

  return (
    <div className="mx-auto w-full text-left" style={{ maxWidth: big ? 560 : 380 }}>
      {/* Foil edge */}
      <div className="rounded-[30px] bg-[conic-gradient(from_210deg,#ff2252,#ffd2a8,#ff7a9c,#ff2252,#ffd2a8,#ff2252)] p-[2.5px] shadow-[0_0_44px_rgba(255,34,82,0.32)]">
        <div className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(165deg,#7a0e2c_0%,#4b0820_45%,#2b0412_100%)] px-5 pb-6 pt-5">
          {/* A soft diagonal sheen, like light across foil */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_34%,rgba(255,255,255,0.035)_48%,transparent_62%)]" />
          <div className="relative flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className={`font-display leading-none text-white ${big ? "text-5xl" : "text-4xl"}`}>{name}</p>
                {edition && <p className="mt-1.5 text-[0.7rem] font-medium uppercase tracking-[0.2em] text-white/55">{edition}</p>}
              </div>
              <span className="rounded-full border border-white/25 bg-black/20 px-3 py-1 text-xs font-semibold tabular-nums text-white">
                {total} pts
              </span>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/25 px-2 py-3">
              <Radar labels={titles.map((t) => t.title)} values={arr} />
            </div>

            <ul className="flex flex-col gap-3.5">
              {items.map((item, i) => {
                const value = arr[i];
                const { title, detail } = titles[i];
                const top = i === topIdx && value > 0;
                return (
                  <li key={item.id} className="flex flex-col">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className={`min-w-0 font-medium leading-snug ${big ? "text-xl" : "text-[0.95rem]"} ${top ? "text-white" : "text-white/85"}`}>{title}</span>
                      <span className={`font-display tabular-nums ${big ? "text-3xl" : "text-xl"} ${top ? "text-brand" : "text-white"}`}>{Math.round(value)}</span>
                    </div>
                    {detail && <span className={`leading-snug text-white/50 ${big ? "text-base" : "text-[0.72rem]"}`}>{detail}</span>}
                    {editable ? (
                      <input
                        id={`stat-${item.id}`}
                        type="range"
                        min={0}
                        max={cap}
                        step={1}
                        value={value}
                        onChange={(e) => onChange?.(i, Number(e.target.value))}
                        aria-label={`${title}, points`}
                        style={{ "--pct": `${(value / cap) * 100}%` } as React.CSSProperties}
                        className="dial-range dial-fine -mb-1 mt-0.5"
                      />
                    ) : (
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/12">
                        <div className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out" style={{ width: `${Math.min(100, (value / cap) * 100)}%` }} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {arr.some((v) => v > 0) && (
              <p className="border-t border-white/12 pt-3 text-center text-[0.72rem] font-medium uppercase tracking-[0.18em] text-white/55">
                Built for <span className="text-white">{titles[topIdx].title}</span>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
