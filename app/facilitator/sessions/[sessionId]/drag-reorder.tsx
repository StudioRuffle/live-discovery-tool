"use client";

import { useState } from "react";
import { moveExerciseTo } from "../../actions";

// Drag and drop for the builder: grab an item by its handle and drop it on another item (above or below it,
// depending on which half you hover) or on a phase's empty space to put it at the end of that phase. It works
// across phases too, so dropping into another phase moves the item there.
const TYPE = "application/x-edge-exercise";

export function useRowDrag({ itemId, discoveryId, phase, enabled }: { itemId: string; discoveryId: string; phase: string | null; enabled: boolean }) {
  const [over, setOver] = useState<"before" | "after" | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleProps = enabled
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent<HTMLElement>) => {
          e.dataTransfer.setData(TYPE, itemId);
          e.dataTransfer.effectAllowed = "move";
          const row = e.currentTarget.closest("li");
          if (row) e.dataTransfer.setDragImage(row, 24, 24);
          setDragging(true);
        },
        onDragEnd: () => setDragging(false),
      }
    : {};

  const rowProps = enabled
    ? {
        onDragOver: (e: React.DragEvent<HTMLElement>) => {
          if (!e.dataTransfer.types.includes(TYPE)) return;
          e.preventDefault();
          e.stopPropagation();
          const box = e.currentTarget.getBoundingClientRect();
          setOver(e.clientY < box.top + box.height / 2 ? "before" : "after");
        },
        onDragLeave: (e: React.DragEvent<HTMLElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        },
        onDrop: (e: React.DragEvent<HTMLElement>) => {
          const id = e.dataTransfer.getData(TYPE);
          if (!id) return;
          e.preventDefault();
          e.stopPropagation();
          const after = over === "after";
          setOver(null);
          if (id !== itemId) void moveExerciseTo(discoveryId, id, phase, itemId, after);
        },
      }
    : {};

  const indicator = over === "before" ? "shadow-[0_-3px_0_0_var(--color-brand)]" : over === "after" ? "shadow-[0_3px_0_0_var(--color-brand)]" : "";
  return { handleProps, rowProps, indicator, dragging };
}

// The grip shown at the left of a row.
export function DragHandle({ handleProps }: { handleProps: Record<string, unknown> }) {
  return (
    <span
      {...handleProps}
      title="Drag to reorder"
      aria-label="Drag to reorder"
      className="absolute left-3 top-1/2 grid h-8 w-5 -translate-y-1/2 cursor-grab place-items-center text-white/35 hover:text-white/80 active:cursor-grabbing"
    >
      <svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor" aria-hidden="true">
        {[2, 8, 14].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />))}
      </svg>
    </span>
  );
}

// A phase's whole area as a drop target: dropping on empty space puts the item at the end of the phase.
export function usePhaseDrop({ discoveryId, phase, enabled }: { discoveryId: string; phase: string; enabled: boolean }) {
  const [over, setOver] = useState(false);
  if (!enabled) return { props: {}, over: false };
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent<HTMLElement>) => {
        if (!e.dataTransfer.types.includes(TYPE)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: (e: React.DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: React.DragEvent<HTMLElement>) => {
        const id = e.dataTransfer.getData(TYPE);
        setOver(false);
        if (!id) return;
        e.preventDefault();
        void moveExerciseTo(discoveryId, id, phase, null, true);
      },
    },
  };
}
