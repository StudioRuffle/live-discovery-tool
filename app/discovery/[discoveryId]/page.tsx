import { SITE_URL } from "@/lib/site-config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";
import type { Exercise } from "@/lib/types";
import { isFacilitatorOnly } from "@/lib/facilitator-only";
import { estimateMinutes } from "@/lib/discovery-timing";
import { DiscoveryFlow } from "@/components/discovery/discovery-flow";

// See the old app/join/[sessionId]/page.tsx (pre-0009_discoveries.sql) for
// why this is here - an explicit revalidate window keeps this public,
// link-shared page cacheable instead of defaulting to no-store, which
// some link-preview crawlers use as a signal to decline unfurling it.
export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ discoveryId: string }>;
}): Promise<Metadata> {
  const { discoveryId } = await params;
  const supabase = createPublicClient();
  const { data: discovery } = await supabase
    .from("discoveries")
    .select("session_id, delivery")
    .eq("id", discoveryId)
    .single();

  if (!discovery) return {};

  const { data: session } = await supabase
    .from("sessions")
    .select("name")
    .eq("id", discovery.session_id)
    .single();

  if (!session) return {};

  const isAsync = discovery.delivery === "async";
  const title = isAsync
    ? `${session.name} — A few questions before we meet`
    : `${session.name} — Join the session`;
  const description = isAsync
    ? "A couple of quick questions to help us prepare."
    : "Scan or tap to join in on your phone or laptop.";
  const url = `${SITE_URL}/discovery/${discoveryId}`;
  return {
    title,
    description,
    // og:type and og:url are two of the four REQUIRED properties per the
    // Open Graph spec (ogp.me) - some crawlers (Google's in particular)
    // decline to render a rich card at all without them, even with a
    // valid title/image present. Both are silently missing if we set our
    // own `openGraph` object here without re-specifying them, since it
    // replaces the root layout's (which had `type`) rather than merging.
    openGraph: {
      title,
      description,
      url,
      type: "website",
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Studio Ruffle" }],
    },
    twitter: { title, description, images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Studio Ruffle" }] },
  };
}

// Public, no-PIN link for one discovery - a self-contained, phase-organized
// item list fixed to one delivery mode (async or live) at creation, see
// 0009_discoveries.sql. Replaces the old fixed /questionnaire/[sessionId]
// (always async) and /join/[sessionId] (always live) routes: a session can
// now hold several discoveries, each getting its own link here instead of
// there only ever being one of each delivery per session.
// The "what to expect" lines on the async welcome screen. Time is a rough
// estimate from exerciseUnits (see lib/discovery-timing.ts), to the nearest
// 5 minutes - deliberately generous so nobody feels rushed; the voice-note
// line only appears if some question offers it - a text question's own
// allowAudio flag, or an attendee_references exercise, which always offers
// a voice note as one of its three ways to give a reference (no config
// flag of its own to check, unlike a text question).
function welcomeExpectations(exercises: Exercise[] | null): string[] {
  const items = exercises ?? [];
  const count = items.length;
  if (count === 0) return [];
  const minutes = estimateMinutes(items, 5);
  // Trimmed (2026-09) from six lines to four - a voice-note callout and a
  // standalone "some are a tap/swipe/slider" line were both cut. Voice is
  // discoverable in the moment (the record button is right there on the
  // first text question), and the interaction-variety note is folded into
  // the line below instead of getting its own bullet - each surviving line
  // answers a real "wait, but—" (how long, is this a test, will I lose my
  // progress, who sees this) rather than touring the feature set.
  return [
    `Allow about ${minutes} minutes. There's no need to rush. ${count} questions in 4 short sections.`,
    "There's no right or wrong answer - some are a tap, swipe or slider, not just typing, so go with your gut.",
    "Your progress saves as you go. Come back on the same device to pick up where you left off.",
    "Only the Studio Ruffle team sees your answers.",
  ];
}

export default async function DiscoveryPage({
  params,
}: {
  params: Promise<{ discoveryId: string }>;
}) {
  const { discoveryId } = await params;
  const supabase = createPublicClient();

  const { data: discovery } = await supabase
    .from("discoveries")
    .select("*")
    .eq("id", discoveryId)
    .single();

  if (!discovery) notFound();

  const { data: session } = await supabase
    .from("sessions")
    .select("*")
    .eq("id", discovery.session_id)
    .single();

  if (!session) notFound();

  const isAsync = discovery.delivery === "async";

  if (session.status === "closed") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-ink p-8 text-center text-white">
        <h1 className="font-display text-3xl text-brand">{session.name}</h1>
        <p className="mt-2 text-white/60">This session has ended.</p>
      </main>
    );
  }

  const { data: exercises, error } = await supabase
    .from("exercises")
    .select("*")
    .eq("discovery_id", discoveryId)
    .order("position", { ascending: true });

  if (error) throw new Error(error.message);

  // "Opening moments" and "Present settings" are facilitator-only: it shows in Present mode, never to attendees.
  const attendeeItems = ((exercises as Exercise[] | null) ?? []).filter((e) => !isFacilitatorOnly(e));

  // `clients` has no anon RLS policy (see 0001_init_schema.sql), so the
  // client name comes from a narrow security-definer RPC instead of an
  // embedded select, which would silently come back null. See
  // 0006_session_client_name.sql.
  const { data: clientName } = await supabase.rpc("get_session_client_name", {
    p_session_id: discovery.session_id,
  });

  return (
    <DiscoveryFlow
      sessionId={discovery.session_id}
      clientName={clientName ?? ""}
      discoveryName={discovery.name}
      eventName={session.name}
      items={attendeeItems}
      storageNamespace={discoveryId}
      welcomeBody={
        isAsync
          ? "Thanks for making time. Your answers shape the brand strategy for this event, so the more you tell us, the better it gets."
          : "You're in the room. Work through each exercise as it comes up — there's no rush."
      }
      welcomeExpect={isAsync ? welcomeExpectations(attendeeItems) : undefined}
      completionBody={
        isAsync
          ? "Nothing more to do. We'll bring everyone's answers to our session, and you'll see how yours compare with the room, then build on them together."
          : undefined
      }
    />
  );
}
