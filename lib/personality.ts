// A personality profile for a room, worked out from a pre-discovery: what people said about how the event
// is seen today (word pairs such as Familiar or Fresh) and how it should feel next (a ranking of feelings).
// The workshop shows it, the room adjusts it, and the facilitator keeps what the room adds.

export interface ProfilePair {
  id: string;
  left: string;
  right: string;
  leftCount: number;
  rightCount: number;
  rightPct: number; // 0 to 100: how much of the room picked the right-hand word
  contested: boolean; // the room was nearly split on it
}

export interface ProfileFeeling {
  id: string;
  label: string;
  score: number; // 0 to 100: 100 if everyone ranked it first
}

export interface Profile {
  pairs: ProfilePair[];
  feelings: ProfileFeeling[];
  summary: string; // written from the numbers
}

const title = (label: string) => {
  const at = label.indexOf(" - ");
  return at === -1 ? label : label.slice(0, at);
};

export function buildProfile(
  pairs: { id: string; left: string; right: string }[],
  pairRows: { payload: unknown }[],
  items: { id: string; label: string }[],
  rankRows: { payload: unknown }[]
): Profile {
  const outPairs: ProfilePair[] = pairs.map((p) => {
    let leftCount = 0;
    let rightCount = 0;
    for (const r of pairRows) {
      const pl = r.payload as { pairId?: string; choice?: string };
      if (pl.pairId !== p.id) continue;
      if (pl.choice === "left") leftCount++;
      else if (pl.choice === "right") rightCount++;
    }
    const total = leftCount + rightCount;
    const rightPct = total ? Math.round((rightCount / total) * 100) : 50;
    return { id: p.id, left: p.left, right: p.right, leftCount, rightCount, rightPct, contested: total >= 2 && Math.abs(rightPct - 50) < 12 };
  });

  const ranks = new Map<string, number[]>();
  for (const r of rankRows) {
    const order = (r.payload as { order?: unknown }).order;
    if (!Array.isArray(order)) continue;
    order.forEach((id, i) => ranks.set(String(id), [...(ranks.get(String(id)) ?? []), i + 1]));
  }
  const n = items.length;
  const feelings: ProfileFeeling[] = items.map((item) => {
    const list = ranks.get(item.id) ?? [];
    const mean = list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
    const score = mean === null || n < 2 ? 50 : Math.round((1 - (mean - 1) / (n - 1)) * 100);
    return { id: item.id, label: title(item.label), score };
  });

  return { pairs: outPairs, feelings, summary: writeSummary(outPairs) };
}

// One plain sentence from the numbers: which way the word pairs lean today.
export function writeSummary(pairs: ProfilePair[]): string {
  const leans = pairs
    .map((p) => ({ word: p.rightPct >= 50 ? p.right : p.left, strength: Math.abs(p.rightPct - 50) }))
    .filter((l) => l.strength >= 12)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 2)
    .map((l) => l.word);
  return leans.length ? `Today it leans ${leans.join(" and ")}.` : "Not enough answers yet to describe it.";
}
