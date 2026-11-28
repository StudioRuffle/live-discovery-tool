"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { updateIntroText } from "../../actions";
import { IntroTextField } from "./intro-text-field";
import { SubmitButton } from "@/components/submit-button";

const primaryButtonClass =
  "self-start rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50";
const secondaryButtonClass =
  "self-start rounded-xl glass px-4 py-2 text-sm font-semibold text-white";

// Shared edit form for the two exercise types with nothing else editable
// here - keep_cut has no other config, visual_reaction's images are
// managed separately via ImageManager, not this form.
export function IntroOnlyEditForm({
  exerciseId,
  defaultIntroText,
  helperText,
  onDone,
}: {
  exerciseId: string;
  defaultIntroText?: string | null;
  helperText: string;
  onDone: () => void;
}) {
  return (
    <form
      action={async (formData) => {
        await updateIntroText(formData);
        onDone();
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="exercise_id" value={exerciseId} />
      <p className="text-sm text-white/50">{helperText}</p>
      <IntroTextField defaultValue={defaultIntroText} />
      <div className="flex gap-2">
        <SubmitButton className={`group ${primaryButtonClass}`}><span className="inline-flex items-center gap-3">Save<ArrowIcon direction="right" /></span></SubmitButton>
        <button type="button" onClick={onDone} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}
