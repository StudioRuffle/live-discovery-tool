import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";
import type { Exercise } from "@/lib/types";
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
  const url = `https://live-discovery-tool.netlify.app/discovery/${discoveryId}`;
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
      items={(exercises as Exercise[]) ?? []}
      storageNamespace={discoveryId}
      welcomeBody={
        isAsync
          ? "Please take your time with the following questions, these will help to form your brand's strategy. The more detail around your answers the better."
          : "You're in the room. Work through each exercise as it comes up — there's no rush."
      }
    />
  );
}
