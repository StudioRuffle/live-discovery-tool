// Rebuilds a repeatable-row config array (pairs, competitors, items,
// swatches, stages, traits, buckets...) from parallel form arrays, reusing
// each row's existing id when the edit form sent one back (so past
// responses referencing that id - e.g. a pairId/competitorId in an old
// submission - stay attributable to the same row after an edit) and only
// minting a fresh id for a genuinely new row. `ids` is empty on create
// (nothing to reuse yet). A plain sync utility, not a server action -
// can't live in actions.ts (a "use server" file may only export async
// functions).
export function zipWithIds<T extends { id: string }>(
  ids: string[],
  fields: Record<string, string[]>
): T[] {
  const keys = Object.keys(fields);
  const length = fields[keys[0]]?.length ?? 0;
  const rows: T[] = [];
  for (let i = 0; i < length; i++) {
    const row: Record<string, string> = { id: ids[i] || crypto.randomUUID() };
    for (const key of keys) {
      row[key] = fields[key][i]?.trim() ?? "";
    }
    rows.push(row as unknown as T);
  }
  return rows;
}
