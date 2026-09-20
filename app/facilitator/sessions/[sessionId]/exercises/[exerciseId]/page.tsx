import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isGalleryChoiceType,
  isGallerySortType,
  type Exercise,
  type GalleryChoiceConfig,
  type GallerySortConfig,
  type QuestionnaireConfig,
  type VisualReactionConfig,
} from "@/lib/types";
import { ImageManager } from "./image-manager";
import { VisualReactionPanel } from "./visual-reaction-panel";
import { QuestionnairePanel } from "./questionnaire-panel";
import { ExercisePanelSwitch } from "../../exercise-panel-switch";

export default async function ExerciseResultsPage({
  params,
}: {
  params: Promise<{ sessionId: string; exerciseId: string }>;
}) {
  const { exerciseId } = await params;
  const supabase = createAdminClient();

  const { data: exercise } = await supabase
    .from("exercises")
    .select("*")
    .eq("id", exerciseId)
    .single();

  if (!exercise) notFound();

  if (exercise.type === "visual_reaction") {
    const images = (exercise.config as VisualReactionConfig).images ?? [];
    return (
      <main className="relative min-h-screen bg-ink px-8 pb-8 pt-20 text-white">
        <div className="mx-auto mb-8 max-w-5xl rounded-2xl border border-line bg-white/[0.03] p-6">
          <h2 className="mb-3 font-semibold text-white">
            Manage images — reorder or remove before the session starts
          </h2>
          <ImageManager exerciseId={exerciseId} images={images} />
        </div>
        <VisualReactionPanel exerciseId={exerciseId} images={images} />
      </main>
    );
  }

  // The 4 other gallery-based types (isGallerySortType/isGalleryChoiceType)
  // share visual_reaction's config.images shape, so they get the same
  // inline image manager here - the one place a facilitator can still add
  // images if they didn't finish the two-step create flow inline.
  if (isGallerySortType(exercise.type) || isGalleryChoiceType(exercise.type)) {
    const images = (exercise.config as GallerySortConfig | GalleryChoiceConfig).images ?? [];
    return (
      <main className="relative min-h-screen bg-ink px-8 pb-8 pt-20 text-white">
        <div className="mx-auto mb-8 max-w-5xl rounded-2xl border border-line bg-white/[0.03] p-6">
          <h2 className="mb-3 font-semibold text-white">
            Manage images — reorder or remove before the session starts
          </h2>
          <ImageManager exerciseId={exerciseId} images={images} />
        </div>
        <ExercisePanelSwitch exercise={exercise as Exercise} />
      </main>
    );
  }

  return (
    <main className="relative min-h-screen bg-ink px-8 pb-8 pt-20 text-white">
      {exercise.type === "questionnaire" ? (
        <QuestionnairePanel
          exerciseId={exerciseId}
          config={exercise.config as QuestionnaireConfig}
        />
      ) : (
        <ExercisePanelSwitch exercise={exercise as Exercise} />
      )}
    </main>
  );
}
