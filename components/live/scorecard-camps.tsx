"use client";

import { ScorecardGroups } from "./scorecard-groups";
import { usePeople, useShowNames } from "./live-people";
import type { Exercise, PointAllocationConfig } from "@/lib/types";

// The second scorecard slide: everyone's own card, grouped by what they put the most on. It follows the
// room's card, so by the time it's on screen the answers have been revealed.
export function ScorecardCamps({ exercise, prompt }: { exercise: Pick<Exercise, "id" | "config">; prompt: string }) {
  const data = usePeople(exercise.id);
  const names = useShowNames();
  return (
    <div className="flex flex-col gap-8">
      <p className="headline mx-auto max-w-4xl text-balance text-center text-4xl leading-snug text-white">{prompt}</p>
      {data && data.rows.length > 0 ? (
        <ScorecardGroups config={exercise.config as unknown as PointAllocationConfig} people={data.people} rows={data.rows} names={names} />
      ) : (
        <p className="text-center text-2xl text-white/40">No cards yet.</p>
      )}
    </div>
  );
}
