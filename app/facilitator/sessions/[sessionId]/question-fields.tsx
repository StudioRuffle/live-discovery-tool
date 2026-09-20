import type { QuestionItemConfig, QuestionnaireQuestionKind } from "@/lib/types";

// Matches the exercise-type naming from the Figma redesign's question-type
// dropdown ("Word Selection", "Slider Question", "Missing Word Question",
// "Standard Question", "Priority Ranking"/"Drag & Drop Ranking" - the same
// kind under two names there, one `ranking` kind here).
export const KIND_OPTIONS: { value: QuestionnaireQuestionKind; label: string }[] = [
  { value: "text", label: "Standard Question" },
  { value: "choice", label: "Choice Question" },
  { value: "scale", label: "Rating Question" },
  { value: "scales", label: "Slider Question" },
  { value: "ranking", label: "Priority Ranking" },
  { value: "fill", label: "Missing Word Question" },
  { value: "wordbank", label: "Word Selection" },
];

const fieldClass =
  "w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40";
const labelClass = "text-xs font-semibold uppercase tracking-wide text-white/45";

// The authoring-side mirror of QuestionBody's (components/discovery/
// question-body.tsx) answering-side kind switch - one labelled field block
// per kind, using newline-separated textareas for repeatable lists
// (options, ranking items, wordbank groups/bank) rather than per-row
// add/remove controls, to keep this already-large form's surface area
// manageable. `name` attributes must match what question-item-actions.ts's
// readKindFields() parses.
export function QuestionFields({
  kind,
  defaults,
}: {
  kind: QuestionnaireQuestionKind;
  defaults?: QuestionItemConfig;
}) {
  if (kind === "text") return null;

  if (kind === "choice") {
    return (
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Options (one per line)</span>
          <textarea
            name="options"
            rows={3}
            required
            defaultValue={defaults?.options?.join("\n")}
            className={fieldClass}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" name="allow_note" defaultChecked={defaults?.allowNote} />
          Allow an optional &ldquo;why?&rdquo; note
        </label>
      </div>
    );
  }

  if (kind === "scale") {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Min</span>
            <input
              type="number"
              name="scale_min"
              defaultValue={defaults?.scaleMin ?? 1}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Max</span>
            <input
              type="number"
              name="scale_max"
              defaultValue={defaults?.scaleMax ?? 5}
              className={fieldClass}
            />
          </label>
        </div>
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Min label</span>
            <input type="text" name="min_label" defaultValue={defaults?.minLabel} className={fieldClass} />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Max label</span>
            <input type="text" name="max_label" defaultValue={defaults?.maxLabel} className={fieldClass} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" name="allow_note" defaultChecked={defaults?.allowNote} />
          Allow an optional &ldquo;why?&rdquo; note
        </label>
      </div>
    );
  }

  if (kind === "scales") {
    return (
      <label className="flex flex-col gap-1">
        <span className={labelClass}>Rows to rate, 1-5 each (one per line)</span>
        <textarea
          name="rows"
          rows={3}
          required
          defaultValue={defaults?.rows?.map((r) => r.label).join("\n")}
          className={fieldClass}
        />
      </label>
    );
  }

  if (kind === "ranking") {
    return (
      <label className="flex flex-col gap-1">
        <span className={labelClass}>Items to rank (one per line)</span>
        <textarea
          name="items"
          rows={3}
          required
          defaultValue={defaults?.items?.map((i) => i.label).join("\n")}
          className={fieldClass}
        />
      </label>
    );
  }

  if (kind === "fill") {
    return (
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Sentence, use ___ for each blank</span>
          <input
            type="text"
            name="template"
            required
            placeholder="EDGE is ___, not ___"
            defaultValue={defaults?.template}
            className={fieldClass}
          />
        </label>
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Repeat sentence</span>
            <input
              type="number"
              name="count"
              min={1}
              defaultValue={defaults?.count ?? 1}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Blank width</span>
            <select name="blank_width" defaultValue={defaults?.blankWidth ?? "sm"} className={fieldClass}>
              <option value="sm">Word</option>
              <option value="lg">Phrase</option>
            </select>
          </label>
        </div>
      </div>
    );
  }

  if (kind === "wordbank") {
    return (
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Word bank (one per line)</span>
          <textarea
            name="word_options"
            rows={3}
            required
            defaultValue={defaults?.wordOptions?.join("\n")}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Groups - one per line, as &ldquo;Label | max picks&rdquo;</span>
          <textarea
            name="groups"
            rows={2}
            required
            placeholder="Sounds like | 5"
            defaultValue={defaults?.wordGroups?.map((g) => `${g.label} | ${g.max}`).join("\n")}
            className={fieldClass}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" name="allow_custom" defaultChecked={defaults?.allowCustom} />
          Allow typing a word not in the bank
        </label>
      </div>
    );
  }

  return null;
}
