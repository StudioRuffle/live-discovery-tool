// An exercise's intro_text can carry an optional headline: a first line
// starting "# ", then the guide text underneath, and an optional last line
// starting "> " that replaces the small hint shown with the exercise's
// controls ("Tap them in order, most important first."). Stored in the one
// existing intro_text column so no schema or per-exercise action has to
// change, and plain intro text (no "# " or "> " line) keeps working exactly
// as before.
export function parseIntroText(raw: string | null | undefined): { title?: string; body: string; hint?: string } {
  const text = (raw ?? "").trim();
  const match = /^#[ \t]+([^\n]*)(?:\n+([\s\S]*))?$/.exec(text);
  const title = match ? match[1].trim() || undefined : undefined;
  const rest = match ? (match[2] ?? "").trim() : text;
  const hintMatch = /(?:^|\n+)>[ \t]*([^\n]*)$/.exec(rest);
  if (!hintMatch) return { title, body: rest };
  return { title, body: rest.slice(0, hintMatch.index).trim(), hint: hintMatch[1].trim() || undefined };
}

export function formatIntroText(title: string, body: string, hint = ""): string {
  const t = title.trim().replace(/\s*\n\s*/g, " ");
  const b = body.trim();
  const h = hint.trim().replace(/\s*\n\s*/g, " ");
  const main = !t ? b : b ? `# ${t}\n${b}` : `# ${t}`;
  if (!h) return main;
  return main ? `${main}\n> ${h}` : `> ${h}`;
}
