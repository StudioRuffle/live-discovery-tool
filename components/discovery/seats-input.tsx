import { useState } from "react";
import { FooterButton } from "./footer-slot";
import { splitLabel } from "./option-label";
import { SeatGrid } from "./seat-icons";
import { seatColor, seatOwners, type seatLayout } from "@/lib/seats";
import type { AllocationItem } from "@/lib/types";

// The seats version of the point allocation, as a cinema: an empty block of seats that you build up.
// Pick an audience, tap seats to fill them, or choose a number from its list. Everything starts empty.
export function SeatsInput({
  items,
  layout,
  allocations,
  onChange,
  onSubmit,
  submitting,
  submitError,
  hint,
}: {
  items: AllocationItem[];
  totalPoints: number;
  layout: NonNullable<ReturnType<typeof seatLayout>>;
  allocations: Record<string, number>;
  onChange: (itemId: string, points: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  hint?: string;
}) {
  const { count, unit, columns } = layout;
  const [active, setActive] = useState(0);
  const seats = items.map((i) => Math.round((allocations[i.id] ?? 0) / unit));
  const filled = seats.reduce((a, b) => a + b, 0);
  const free = count - filled;
  const owners = seatOwners(seats, count);
  const colors = items.map((_, i) => seatColor(i));

  function setSeats(index: number, next: number) {
    const capped = Math.max(0, Math.min(next, seats[index] + free));
    onChange(items[index].id, capped * unit);
  }

  function onSeat(_seat: number, owner: number | null) {
    if (owner === null) setSeats(active, seats[active] + 1);
    else setSeats(owner, seats[owner] - 1);
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div className="sticky top-2 z-20 flex flex-col gap-5 rounded-2xl border border-white/10 bg-[#3d0618]/80 px-5 pb-6 pt-5 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-white/45">
            {free === 0 ? "Room full" : "Build the room"}
          </span>
          <span className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors duration-200 ${free === 0 ? "border-brand/60 bg-brand/10 text-brand" : "border-white/12 text-white"}`}>
            {filled}
            <span className="font-normal text-white/40"> / {count} seats</span>
          </span>
        </div>
        <div className="rounded-md bg-white/[0.06] py-1.5 text-center text-[0.6rem] font-medium uppercase tracking-[0.4em] text-white/40">Stage</div>
        <SeatGrid owners={owners} colors={colors} columns={columns} activeOwner={active} onSeat={onSeat} gap="gap-x-2.5 gap-y-3.5" />
        <span className="sr-only">{filled} of {count} seats filled. Each seat is {unit} places.</span>
      </div>

      <p className="text-center text-sm text-white/55">{hint ?? "Pick who the seats are for, then tap empty seats to fill them."}</p>

      <ul className="flex flex-col gap-2">
        {items.map((item, index) => {
          const { title } = splitLabel(item.label);
          const color = colors[index];
          const on = index === active;
          const max = seats[index] + free;
          return (
            <li key={item.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActive(index)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setActive(index);
                  }
                }}
                aria-pressed={on}
                className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors duration-200 ${on ? "border-brand/70 bg-brand/10" : "border-white/[0.08] bg-white/[0.03]"}`}
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border"
                  style={seats[index] > 0 ? { background: color, borderColor: color } : { borderColor: color }}
                />
                <span className="min-w-0 flex-1 text-left text-[0.95rem] font-medium leading-snug text-white">{title}</span>
                <label className="sr-only" htmlFor={`seats-${item.id}`}>
                  Seats for {title}
                </label>
                <select
                  id={`seats-${item.id}`}
                  value={seats[index]}
                  onClick={(e) => e.stopPropagation()}
                  onFocus={() => setActive(index)}
                  onChange={(e) => setSeats(index, Number(e.target.value))}
                  className="glass-field shrink-0 rounded-xl px-3 py-1.5 text-sm font-medium tabular-nums text-white outline-none"
                >
                  {Array.from({ length: max + 1 }, (_, n) => (
                    <option key={n} value={n} className="text-black">
                      {n * unit}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          );
        })}
      </ul>

      <FooterButton onClick={onSubmit} disabled={submitting || free !== 0} idle={free !== 0}>
        {submitting ? "Saving…" : free !== 0 ? `${free} ${free === 1 ? "seat" : "seats"} to fill` : "Continue"}
      </FooterButton>
      {submitError && (
        <p role="alert" className="text-center text-sm text-red-300">
          {submitError}{" "}
          <button type="button" onClick={onSubmit} className="underline">
            Try again
          </button>
        </p>
      )}
    </div>
  );
}
