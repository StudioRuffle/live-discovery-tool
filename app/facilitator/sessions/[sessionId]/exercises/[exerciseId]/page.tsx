import { ArrowIcon } from "@/components/discovery/arrow-icon";
import Link from "next/link";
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

// This whole page has no shared layout/nav wrapping it (no
// app/facilitator/**/layout.tsx defines one), so it's otherwise a dead
// end - browser Back is the only way out. Never mattered much when a
// session held one or two image-based exercises; matters a lot more now
// that a 25-item template can hold five of them.
function BackToSessionLink({ sessionId }: { sessionId: string }) {
  return (
    <Link
      href={`/facilitator/sessions/${sessionId}`}
      className="mx-auto mb-6 block max-w-5xl text-sm font-semibold text-brand hover:underline"
    >
      &larr; Back to session
    </Link>
  );
}

// A real button, not just the quiet top-of-page link above - sits right
// after the image manager, where a facilitator's eyes already are once
// they've finished uploading/captioning, instead of asking them to
// scroll back up to find a way out.
function DoneButton({ sessionId }: { sessionId: string }) {
  return (
    <Link
      href={`/facilitator/sessions/${sessionId}`}
      className="group mt-4 inline-flex items-center gap-3 rounded-xl glass-btn px-5 py-2.5 text-sm font-medium"
    >
      Done, back to session
      <ArrowIcon direction="right" />
    </Link>
  );
}

// How many different people have answered this exercise - drives the image
// manager's heading and remove confirmation, so a facilitator is told when
// removing an image would drop other people's reactions.
async function countRespondents(
  supabase: ReturnType<typeof createAdminClient>,
  exerciseId: string
): Promise<number> {
  const { data } = await supabase.from("responses").select("attendee_id").eq("exercise_id", exerciseId);
  return new Set((data ?? []).map((r) => r.attendee_id)).size;
}

function ManageImagesHeading({ respondents }: { respondents: number }) {
  return (
    <h2 className="mb-3 font-semibold text-white">
      {respondents > 0
        ? `Manage images — ${respondents} ${respondents === 1 ? "person has" : "people have"} already responded, so removing an image drops their reactions to it`
        : "Manage images — reorder or remove before the session starts"}
    </h2>
  );
}

export default async function ExerciseResultsPage({
  params,
}: {
  params: Promise<{ sessionId: string; exerciseId: string }>;
}) {
  const { sessionId, exerciseId } = await params;
  const supabase = createAdminClient();

  const { data: exercise } = await supabase
    .from("exercises")
    .select("*")
    .eq("id", exerciseId)
    .single();

  if (!exercise) notFound();

  if (exercise.type === "visual_reaction") {
    const images = (exercise.config as VisualReactionConfig).images ?? [];
    const respondents = await countRespondents(supabase, exerciseId);
    return (
      <main className="relative min-h-screen px-8 pb-8 pt-20 text-white">
        <BackToSessionLink sessionId={sessionId} />
        <div className="mx-auto mb-8 max-w-5xl rounded-2xl glass-still p-6">
          <ManageImagesHeading respondents={respondents} />
          <ImageManager exerciseId={exerciseId} images={images} allowVideo respondents={respondents} />
          <DoneButton sessionId={sessionId} />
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
    const respondents = await countRespondents(supabase, exerciseId);
    return (
      <main className="relative min-h-screen px-8 pb-8 pt-20 text-white">
        <BackToSessionLink sessionId={sessionId} />
        <div className="mx-auto mb-8 max-w-5xl rounded-2xl glass-still p-6">
          <ManageImagesHeading respondents={respondents} />
          <ImageManager exerciseId={exerciseId} images={images} respondents={respondents} />
          <DoneButton sessionId={sessionId} />
        </div>
        <ExercisePanelSwitch exercise={exercise as Exercise} />
      </main>
    );
  }

  return (
    <main className="relative min-h-screen px-8 pb-8 pt-20 text-white">
      <BackToSessionLink sessionId={sessionId} />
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
