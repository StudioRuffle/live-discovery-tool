import { PoolBuilder } from "./pool-builder";
import type {
  Exercise,
  PointAllocationConfig,
  PriorityRankingConfig,
  QuestionItemConfig,
  QuestionnaireQuestionKind,
} from "@/lib/types";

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
  { value: "rivals", label: "Rival Slots" },
  { value: "wall", label: "Write & Vote" },
  { value: "predict", label: "Predict the room" },
];

const fieldClass =
  "w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none";
const labelClass = "text-xs font-semibold uppercase tracking-wide text-white/45";

// An exercise is "referenceable" from a text question's live reference-list
// toggle when it holds the same `{id, label}[]` shape a priority_ranking
// exercise does - currently that's priority_ranking itself, or a
// ranking-kind question (QuestionItemConfig.items is the identical shape).
function isReferenceable(exercise: Exercise): boolean {
  if (exercise.type === "priority_ranking" || exercise.type === "point_allocation") return true;
  if (exercise.type === "question") {
    return (exercise.config as QuestionItemConfig).kind === "ranking";
  }
  return false;
}

function referenceCandidateLabel(exercise: Exercise): string {
  if (exercise.type === "priority_ranking") {
    const count = (exercise.config as PriorityRankingConfig).items?.length ?? 0;
    return `Priority Ranking (${count} items)`;
  }
  if (exercise.type === "point_allocation") {
    const count = (exercise.config as PointAllocationConfig).items?.length ?? 0;
    return `Point Allocation (${count} items)`;
  }
  return (exercise.config as QuestionItemConfig).text || "Priority Ranking question";
}

// Exercises whose result can be guessed: a side per trade-off pair, or which
// item comes out on top of a ranking or a point split.
export function isPredictable(exercise: Exercise): boolean {
  if (exercise.type === "values_tension" || exercise.type === "word_choice" || exercise.type === "priority_ranking" || exercise.type === "point_allocation") return true;
  return exercise.type === "question" && (exercise.config as QuestionItemConfig).kind === "ranking";
}

function predictableLabel(exercise: Exercise): string {
  if (exercise.type === "values_tension") return "Pick-a-side pairs";
  if (exercise.type === "word_choice") return "Word pairs";
  if (exercise.type === "priority_ranking") return `Priority ranking (${(exercise.config as PriorityRankingConfig).items?.length ?? 0} items)`;
  if (exercise.type === "point_allocation") return `Point split (${(exercise.config as PointAllocationConfig).items?.length ?? 0} items)`;
  return (exercise.config as QuestionItemConfig).text || "Ranking question";
}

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
  allItems,
  currentItemId,
  poolSources,
}: {
  kind: QuestionnaireQuestionKind;
  defaults?: QuestionItemConfig;
  // Every exercise in this discovery, for kind "text"'s reference-list
  // dropdown - undefined in the (rare) context where a caller doesn't have
  // this handy, in which case the dropdown just doesn't render.
  allItems?: Exercise[];
  currentItemId?: string;
  // Earlier discoveries the poster-vote picker can draw lines from (wall only).
  poolSources?: { id: string; label: string }[];
}) {
  if (kind === "text") {
    const candidates = (allItems ?? []).filter((i) => i.id !== currentItemId && isReferenceable(i));
    return (
      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" name="allow_audio" defaultChecked={defaults?.allowAudio} />
          Also let people record a voice note instead of typing
        </label>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" name="skip_depth_nudge" defaultChecked={defaults?.skipDepthNudge} />
          Expects a short answer (e.g. yes/no) — skip the &ldquo;say more&rdquo; prompt
        </label>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" name="allow_skip" defaultChecked={defaults?.allowSkip} />
          Show a Skip button, for questions where it&rsquo;s fine to have nothing to add
        </label>
        {candidates.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Show a reference list from an earlier exercise (optional)</span>
            <select
              name="reference_exercise_id"
              defaultValue={defaults?.referenceExerciseId ?? ""}
              className={fieldClass}
            >
              <option value="">None</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {referenceCandidateLabel(c)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    );
  }

  if (kind === "wall") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-xs text-white/50">
          Everyone writes a few short ideas. You then open voting, the ideas appear shuffled and anonymous on every phone, and each
          person spends their votes. You move it along from the Answers tab.
        </p>
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Ideas each</span>
            <input type="number" name="max_ideas" min={1} max={5} defaultValue={defaults?.maxIdeas ?? 3} className={fieldClass} />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className={labelClass}>Votes each</span>
            <input type="number" name="votes_each" min={1} max={10} defaultValue={defaults?.votesEach ?? 3} className={fieldClass} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-white/80">
          <input type="checkbox" name="ranked" defaultChecked={defaults?.ranked ?? false} />
          Ranked picks (1st choice counts most, then 2nd…)
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Fill-in-the-blank parts (optional, one per line)</span>
          <textarea
            name="blanks"
            rows={2}
            defaultValue={(defaults?.blanks ?? []).join("\n")}
            placeholder={"Rivals believe\nEDGE believes"}
            className={fieldClass}
          />
        </label>
        {currentItemId && poolSources && (
          <PoolBuilder
            exerciseId={currentItemId}
            initialPool={defaults?.pool ?? []}
            initialSourceId={defaults?.poolSourceId}
            sources={poolSources}
          />
        )}
      </div>
    );
  }

  if (kind === "predict") {
    const candidates = (allItems ?? []).filter((i) => i.id !== currentItemId && isPredictable(i));
    return (
      <div className="flex flex-col gap-3">
        <p className="text-xs text-white/50">
          Before the results are revealed, everyone guesses how the room will answer another exercise. Place this just before that
          exercise. After the reveal it shows who read the room best.
        </p>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Guess the result of</span>
          <select name="target_exercise_id" required defaultValue={defaults?.targetExerciseId ?? ""} className={fieldClass}>
            <option value="" disabled>
              Choose an exercise
            </option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {predictableLabel(c)}
              </option>
            ))}
          </select>
        </label>
        {candidates.length === 0 && (
          <p className="text-xs text-amber-300/90">Add the exercise you want people to predict first (trade-off pairs, a ranking or a point split).</p>
        )}
      </div>
    );
  }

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
