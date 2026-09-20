// Shared "intro / guide text" textarea dropped into every exercise-create
// form (pair, keep_cut, visual_reaction, perceptual_map, priority_ranking)
// - optional framing copy shown to attendees above the exercise in the
// live Workshop. Named `intro_text` to match what the 5 create actions in
// app/facilitator/actions.ts read via readIntroText().
export function IntroTextField() {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-white/45">
        Intro / guide text (optional)
      </span>
      <textarea
        name="intro_text"
        rows={2}
        placeholder="Shown to attendees above this exercise"
        className="w-full rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
      />
    </label>
  );
}
