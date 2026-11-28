// "1 response" / "2 responses" - the count line at the top of every
// facilitator results panel. A hard-coded "responses" read "1 responses"
// for a single answer on eight of the panels.
export function responseCount(n: number): string {
  return `${n} ${n === 1 ? "response" : "responses"}`;
}
