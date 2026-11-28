"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { ReactionIcon } from "@/components/reaction-icon";
import { updateVisualReactionSettings } from "../../actions";
import { IntroTextField } from "./intro-text-field";
import type { VisualReactionConfig } from "@/lib/types";
import { SubmitButton } from "@/components/submit-button";

const primaryButtonClass =
  "self-start rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50";
const secondaryButtonClass =
  "self-start rounded-xl glass px-4 py-2 text-sm font-semibold text-white";
const inputClass =
  "w-full rounded-xl glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none";
const labelClass =
  "text-xs font-semibold uppercase tracking-wide text-white/45";

// Edit form for visual_reaction: intro text plus the wording of the two
// reaction buttons and the instruction line above them. Images are still
// managed separately via ImageManager on the results page.
export function VisualReactionEditForm({
  exerciseId,
  defaultIntroText,
  config,
  onDone,
}: {
  exerciseId: string;
  defaultIntroText?: string | null;
  config: VisualReactionConfig;
  onDone: () => void;
}) {
  return (
    <form
      action={async (formData) => {
        await updateVisualReactionSettings(formData);
        onDone();
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="exercise_id" value={exerciseId} />
      <p className="text-sm text-white/50">
        Add, reorder, caption or remove images with the Manage images button on this item.
        Leave the wording blank to use the defaults.
      </p>
      <IntroTextField defaultValue={defaultIntroText} />
      <label className="flex flex-col gap-1">
        <span className={labelClass}>Instruction under the image</span>
        <input
          name="instruction"
          defaultValue={config.instruction ?? ""}
          placeholder="Would this work for us? Tap one."
          className={inputClass}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className={`${labelClass} flex items-center gap-1.5`}>
            <ReactionIcon direction="up" className="-my-1 h-7 w-7" /> button
          </span>
          <input
            name="up_label"
            defaultValue={config.upLabel ?? ""}
            placeholder="Right for us"
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={`${labelClass} flex items-center gap-1.5`}>
            <ReactionIcon direction="down" className="-my-1 h-7 w-7" /> button
          </span>
          <input
            name="down_label"
            defaultValue={config.downLabel ?? ""}
            placeholder="Not for us"
            className={inputClass}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <SubmitButton className={`group ${primaryButtonClass}`}><span className="inline-flex items-center gap-3">Save<ArrowIcon direction="right" /></span></SubmitButton>
        <button type="button" onClick={onDone} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}
