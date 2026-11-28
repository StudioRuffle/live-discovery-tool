// The "seats" version of point allocation, drawn as a cinema: the budget is a block of empty seats
// (300 points = 30 seats, ten points each) and each audience fills in some of them.

// One clearly different colour per audience, so every group reads apart at a glance. Each audience keeps
// its colour wherever it appears (the phone, the room screen), whatever order they are listed in.
export const SEAT_COLORS = ["#ff2252", "#ffd23f", "#5ce1c6", "#ff8fb8", "#7db7ff", "#ff8a3d", "#b79cff", "#fdf5f2"];
export const seatColor = (index: number) => SEAT_COLORS[index % SEAT_COLORS.length];

export function seatLayout(totalPoints: number): { count: number; unit: number; columns: number } | null {
  for (const count of [30, 20, 25, 15, 12, 10, 6, 5]) {
    if (totalPoints > 0 && totalPoints % count === 0) {
      const columns = count % 10 === 0 ? 10 : count % 5 === 0 ? 5 : count % 6 === 0 ? 6 : count;
      return { count, unit: totalPoints / count, columns };
    }
  }
  return null;
}

// Which audience owns each seat: audiences fill the block in order, left to right, and free seats stay null.
export function seatOwners(counts: number[], total: number): (number | null)[] {
  const owners: (number | null)[] = [];
  counts.forEach((n, i) => {
    for (let k = 0; k < n && owners.length < total; k++) owners.push(i);
  });
  while (owners.length < total) owners.push(null);
  return owners;
}

// Whole seats per audience from averages that don't land on whole seats: biggest remainders get the spares.
export function seatCountsFromAverages(avgPoints: number[], count: number, unit: number): number[] {
  const raw = avgPoints.map((p) => p / unit);
  const whole = raw.map(Math.floor);
  let left = count - whole.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem);
  for (const { i } of order) {
    if (left <= 0) break;
    whole[i]++;
    left--;
  }
  return whole;
}
