import { useEffect, useRef } from "react";
import { FooterButton } from "./footer-slot";
import { ScorecardCard, evenSplit, redistribute } from "./scorecard-card";
import type { AllocationItem } from "@/lib/types";

// The scorecard version of the point allocation: one card, and you drag the stats on it.
// It starts balanced; pulling one stat up draws points from the others, so the card
// always adds up and there is nothing to "run out" of.
export function ScorecardInput({
  items,
  totalPoints,
  allocations,
  onChange,
  onSubmit,
  submitting,
  submitError,
  name,
  edition,
}: {
  items: AllocationItem[];
  totalPoints: number;
  allocations: Record<string, number>;
  onChange: (itemId: string, points: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  name: string;
  edition?: string;
}) {
  const used = items.reduce((sum, item) => sum + (allocations[item.id] ?? 0), 0);
  // No single stat can take more than half the budget, which keeps the card interesting.
  const cap = Math.ceil(totalPoints / 2);

  // Start from an even spread, once, so the card is never empty.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || used !== 0 || items.length === 0) return;
    seeded.current = true;
    evenSplit(items.length, totalPoints).forEach((points, i) => onChange(items[i].id, points));
  }, [used, items, totalPoints, onChange]);

  function setStat(index: number, next: number) {
    const current = items.map((i) => allocations[i.id] ?? 0);
    const updated = redistribute(current, index, next, totalPoints, cap);
    updated.forEach((points, j) => {
      if (points !== current[j]) onChange(items[j].id, points);
    });
  }

  const ready = used === totalPoints;
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <ScorecardCard items={items} values={allocations} total={totalPoints} cap={cap} name={name} edition={edition} onChange={setStat} />
      <FooterButton onClick={onSubmit} disabled={submitting || !ready} idle={!ready}>
        {submitting ? "Saving…" : "Lock in my card"}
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
