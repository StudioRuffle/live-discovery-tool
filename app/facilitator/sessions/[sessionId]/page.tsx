import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/site-url";
import type { Client, Discovery, Exercise } from "@/lib/types";
import { SessionBuilder } from "./session-builder";
import { AnswersDeck } from "./answers-deck";
import { SessionActions } from "./session-actions";
import { SessionTabs } from "./session-tabs";
import { AttendeeList } from "./attendee-list";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const supabase = createAdminClient();

  const { data: session } = await supabase
    .from("sessions")
    .select("*, clients(name)")
    .eq("id", sessionId)
    .single();

  if (!session) notFound();

  const [
    { data: discoveries, error: discoveriesError },
    { data: exercises, error },
    { data: clients },
    { data: attendeeRows },
  ] =
    await Promise.all([
      supabase
        .from("discoveries")
        .select("*")
        .eq("session_id", sessionId)
        .order("position", { ascending: true }),
      supabase
        .from("exercises")
        .select("*")
        .eq("session_id", sessionId)
        .order("position", { ascending: true }),
      supabase.from("clients").select("*").order("name", { ascending: true }),
      supabase
        .from("attendees")
        .select("id, name, joined_at")
        .eq("session_id", sessionId)
        .order("joined_at", { ascending: true }),
    ]);

  if (discoveriesError) throw new Error(discoveriesError.message);
  if (error) throw new Error(error.message);

  const isOpen = session.status === "open";
  const siteUrl = await getSiteUrl();

  const allDiscoveries = (discoveries as Discovery[] | null) ?? [];
  const allItems = ((exercises as Exercise[] | null) ?? []).filter((e) => e.type !== "questionnaire");

  // Every discovery in this client's sessions, offered as the source for opening moments (a pre-discovery) or a recap (an earlier workshop).
  const { data: clientSessions } = await supabase.from("sessions").select("id, name").eq("client_id", session.client_id);
  const sessionNames = new Map((clientSessions ?? []).map((s) => [s.id as string, s.name as string]));
  const { data: sourceRows } = sessionNames.size
    ? await supabase
        .from("discoveries")
        .select("id, name, session_id")
        .in("session_id", [...sessionNames.keys()])
        .order("position", { ascending: true })
    : { data: [] as { id: string; name: string; session_id: string }[] };
  const momentSources = (sourceRows ?? []).map((d) => ({
    id: d.id as string,
    label: `${sessionNames.get(d.session_id as string) ?? "Session"} · ${d.name}`,
  }));

  const buildTab = (
    <SessionBuilder
      sessionId={sessionId}
      siteUrl={siteUrl}
      discoveries={allDiscoveries}
      items={allItems}
      isOpen={isOpen}
      momentSources={momentSources}
    />
  );

  const answersTab = (
    <div className="flex flex-col gap-10">
      <AttendeeList sessionId={sessionId} attendees={attendeeRows ?? []} />
      {allDiscoveries.length === 0 && <p className="text-white/50">No discoveries yet.</p>}
      {[...allDiscoveries]
        .sort((a, b) => a.position - b.position)
        .map((discovery) => (
          <section key={discovery.id} className="flex flex-col gap-3">
            <h2 className="headline text-xl">{discovery.name}</h2>
            <AnswersDeck exercises={allItems.filter((i) => i.discovery_id === discovery.id)} live={discovery.delivery === "live"} />
          </section>
        ))}
    </div>
  );

  return (
    <main className="relative min-h-screen px-8 pb-16 pt-20 text-white">
      <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col gap-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Link
              href={`/facilitator/clients/${session.client_id}`}
              className="text-sm text-white/50 hover:text-white/75"
            >
              &larr; {(session as { clients: { name: string } | null }).clients?.name}
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="headline text-4xl">{session.name}</h1>
              {!isOpen && (
                <span className="glass-still rounded-lg px-3 py-1 text-xs font-medium uppercase text-white/60">
                  Closed — read only
                </span>
              )}
            </div>
          </div>

          <SessionActions
            sessionId={sessionId}
            sessionName={session.name}
            status={session.status}
            clients={(clients as Client[] | null) ?? []}
            currentClientId={session.client_id}
          />
        </div>

        <div className="mx-auto w-full max-w-2xl">
          <SessionTabs build={buildTab} answers={answersTab} />
        </div>
      </div>
    </main>
  );
}
