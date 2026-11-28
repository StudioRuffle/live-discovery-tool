import { SITE_URL } from "@/lib/site-config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";

// See app/discovery/[discoveryId]/page.tsx for why this is here.
export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}): Promise<Metadata> {
  const { sessionId } = await params;
  const supabase = createPublicClient();
  const { data: session } = await supabase
    .from("sessions")
    .select("name")
    .eq("id", sessionId)
    .single();

  if (!session) return {};

  const title = `${session.name} — Welcome`;
  const description = "Welcome to the session.";
  const url = `${SITE_URL}/present/${sessionId}`;
  return {
    title,
    description,
    // See app/discovery/[discoveryId]/page.tsx generateMetadata for why
    // type/url are set explicitly here.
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

// Public, no-PIN screen - a minimal "welcome" placeholder. Attendees are
// sent their actual session link (questionnaire or workshop) directly by
// email, so this page no longer needs to surface a QR/join flow itself.
// Uses the anon client (RLS-scoped), not the admin/service-role one the
// facilitator pages use.
export default async function PresentPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const supabase = createPublicClient();

  const { data: session } = await supabase
    .from("sessions")
    .select("*")
    .eq("id", sessionId)
    .single();

  if (!session) notFound();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ink p-8 text-center text-white">
      <h1 className="font-display text-3xl text-brand">{session.name}</h1>
      <p className="mt-2 text-white/60">
        {session.status === "open"
          ? "Welcome — check your email for your session link."
          : "This session isn't open yet."}
      </p>
    </main>
  );
}
