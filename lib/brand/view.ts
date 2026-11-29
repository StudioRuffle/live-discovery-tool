import type { ViewData } from "@/components/decisions/decisions-view";
import { DECISIONS, OVERVIEW_ID, PHASE_NAME, PHASE_ORDER, blurb, type DecisionContent, type OverviewContent } from "./decisions";

// The strategy page's data, built in one place so the draft page, the client's
// page and the published copy can't drift apart.

// The row in brand_strategy_sections holding the copy the client sees. Editing
// changes the other rows; this one only changes on Publish.
export const PUBLISHED_ID = "published";

export interface Published {
  view: ViewData;
  at: string;
}

// Every line on the page that isn't part of a decision or the overview, with
// its usual wording.
export function defaultText(brand: string): Record<string, string> {
  return {
    brand,
    tag: "Brand Strategy",
    eyebrow: `${brand} Brand Strategy`,
    note: "Every line changes what a designer or copywriter does. Built on your thoughts and insights.",
    rule_label: "Rule",
    proof_label: "Proof",
    never_title: "Never Do",
    never_blurb: "Said directly or ruled out by votes.",
    close_title: "The whole strategy, in one place.",
    close_text: "Save it as a PDF to share with your team, or start again from the top.",
    ...Object.fromEntries(PHASE_ORDER.flatMap((p) => [[`name:${p}`, PHASE_NAME[p]], [`blurb:${p}`, blurb(p, brand)]])),
    ...Object.fromEntries(DECISIONS.map((d) => [`title:${d.id}`, d.title])),
  };
}

// These may be left blank to take the line off the page; any other blank line
// goes back to its usual wording.
const mayBeBlank = (key: string) => key === "note" || key === "never_blurb" || key === "close_text" || key.startsWith("blurb:");

export const isTextKey = (key: string) => key in defaultText("x");

// "editing" keeps a cleared field empty while it is being retyped.
export function resolveText(brand: string, own: Record<string, string> = {}, editing = false): Record<string, string> {
  const text = defaultText(brand);
  for (const [key, value] of Object.entries(own)) {
    if (key in text && (editing || value.trim() || mayBeBlank(key))) text[key] = value;
  }
  return text;
}

export function buildView(
  brand: string,
  decision: (id: string) => DecisionContent | null | undefined,
  overview: OverviewContent | null | undefined,
  editing = false
): ViewData {
  const text = resolveText(brand, overview?.text, editing);
  return {
    brand: text.brand,
    text,
    headline: overview?.headline ?? "",
    phases: PHASE_ORDER.map((phase, i) => ({
      id: phase,
      order: i + 1,
      name: text[`name:${phase}`],
      blurb: text[`blurb:${phase}`],
      summary: overview?.phases?.[phase] ?? "",
      decisions: DECISIONS.filter((d) => d.phase === phase).map((d) => {
        const content = decision(d.id) ?? null;
        // A hidden decision is never sent to the client's browser at all.
        return { id: d.id, title: text[`title:${d.id}`], content: content?.excluded && !editing ? null : content };
      }),
    })),
    never: overview?.never ?? [],
  };
}

export function viewFromRows(brand: string, rows: { section_id: unknown; content: unknown }[]): ViewData {
  const byId = new Map(rows.map((r) => [r.section_id as string, r.content]));
  return buildView(brand, (id) => byId.get(id) as DecisionContent | undefined, byId.get(OVERVIEW_ID) as OverviewContent | undefined);
}

// Whether two copies say the same thing, whatever order their keys come back in
// from the database.
export function sameView(a: ViewData, b: ViewData): boolean {
  const stable = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(stable).join(",")}]`
      : v && typeof v === "object"
        ? `{${Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([x], [y]) => (x < y ? -1 : 1))
            .map(([k, x]) => `${k}:${stable(x)}`)
            .join(",")}}`
        : JSON.stringify(v);
  return stable(a) === stable(b);
}
