// One cinema seat, front on: a rounded backrest over the seat. Empty seats are just an outline.
export function SeatIcon({ color, active = false }: { color?: string; active?: boolean }) {
  const filled = Boolean(color);
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="block w-full transition-colors duration-200 motion-reduce:transition-none">
      <rect x="5" y="2.5" width="14" height="11" rx="4" fill={filled ? color : "none"} stroke={filled ? (active ? "#fdf5f2" : color) : "rgba(255,255,255,0.22)"} strokeWidth={active ? 1.8 : 1.3} />
      <rect x="2.5" y="12.5" width="19" height="8" rx="3.2" fill={filled ? color : "none"} stroke={filled ? (active ? "#fdf5f2" : color) : "rgba(255,255,255,0.22)"} strokeWidth={active ? 1.8 : 1.3} />
    </svg>
  );
}

// The block of seats. A walkway splits the middle, like an aisle. `colors` is the colour for each owner;
// `onSeat` makes the seats tappable (the phone), otherwise they are just drawn (the room screen).
export function SeatGrid({
  owners,
  colors,
  columns,
  activeOwner,
  onSeat,
  gap = "gap-1.5",
}: {
  owners: (number | null)[];
  colors: string[];
  columns: number;
  activeOwner?: number;
  onSeat?: (seatIndex: number, owner: number | null) => void;
  gap?: string;
}) {
  const aisle = columns >= 6 && columns % 2 === 0;
  const half = columns / 2;
  const template = aisle ? `repeat(${half}, minmax(0, 1fr)) 0.7fr repeat(${half}, minmax(0, 1fr))` : `repeat(${columns}, minmax(0, 1fr))`;
  const cells: React.ReactNode[] = [];
  owners.forEach((o, i) => {
    if (aisle && i % columns === half) cells.push(<span key={`aisle-${i}`} aria-hidden="true" />);
    const color = o !== null ? colors[o] : undefined;
    const icon = <SeatIcon color={color} active={o !== null && o === activeOwner} />;
    cells.push(
      onSeat ? (
        <button key={i} type="button" onClick={() => onSeat(i, o)} aria-label={o === null ? "Fill this seat" : "Empty this seat"} className="block rounded-md active:scale-90 motion-safe:transition-transform">
          {icon}
        </button>
      ) : (
        <span key={i} className="block">
          {icon}
        </span>
      )
    );
  });
  return (
    <div className={`grid ${gap}`} style={{ gridTemplateColumns: template }}>
      {cells}
    </div>
  );
}
