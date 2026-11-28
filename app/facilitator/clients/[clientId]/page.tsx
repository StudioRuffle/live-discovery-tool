import { ArrowIcon } from "@/components/discovery/arrow-icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Session } from "@/lib/types";
import { createSession } from "../../actions";
import { createBrandProject } from "../../brand/actions";
import { SessionRow } from "./session-row";
import { SubmitButton } from "@/components/submit-button";

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ archived?: string }>;
}) {
  const { clientId } = await params;
  const showArchived = (await searchParams).archived === "1";
  const supabase = createAdminClient();

  const { data: client } = await supabase
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .single();

  if (!client) notFound();

  const { data: sessions, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  // A closed session counts as archived: it stays out of the list unless you ask to see it.
  const allSessions = (sessions as Session[] | null) ?? [];
  const archived = allSessions.filter((s) => s.status === "closed");
  const visible = showArchived ? allSessions : allSessions.filter((s) => s.status !== "closed");

  // Brand strategy projects. The table may not exist until migration 0015 is
  // run, so a failed read just hides the list rather than breaking the page.
  const { data: brandProjects } = await supabase
    .from("brand_projects")
    .select("id, name")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  return (
    <main className="relative min-h-screen px-8 pb-16 pt-20 text-white">
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-8">
        <div>
          <Link href="/facilitator" className="text-sm text-white/50 hover:text-white/75">
            &larr; Clients
          </Link>
          <h1 className="headline text-4xl">{client.name}</h1>
        </div>

        <form action={createSession} className="flex gap-2">
          <input type="hidden" name="client_id" value={clientId} />
          <input
            type="text"
            name="name"
            placeholder="New session name"
            required
            className="flex-1 rounded-xl glass-field px-4 py-2.5 text-white placeholder:text-white/40 outline-none"
          />
          <SubmitButton
            className="group rounded-xl glass-btn px-5 py-2.5 font-medium"
          ><span className="inline-flex items-center gap-3">Create session<ArrowIcon direction="right" /></span></SubmitButton>
        </form>

        {allSessions.length === 0 && (
          <p className="text-white/50">No sessions yet — create one above.</p>
        )}

        <ul className="flex flex-col gap-2">
          {visible.map((session) => (
            <SessionRow
              key={session.id}
              clientId={clientId}
              sessionId={session.id}
              name={session.name}
              status={session.status}
            />
          ))}
        </ul>

        {archived.length > 0 && (
          <Link
            href={showArchived ? `/facilitator/clients/${clientId}` : `/facilitator/clients/${clientId}?archived=1`}
            className="-mt-4 self-start text-sm text-white/50 hover:text-white"
          >
            {showArchived ? "Hide archived sessions" : `Show archived sessions (${archived.length})`}
          </Link>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">Brand strategy</h2>
          {brandProjects && brandProjects.length > 0 && (
            <ul className="flex flex-col gap-2">
              {brandProjects.map((p) => (
                <li key={p.id as string}>
                  <Link
                    href={`/facilitator/brand/${p.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl glass px-4 py-3"
                  >
                    <span className="min-w-0 truncate font-semibold">{p.name as string}</span>
                    <span aria-hidden="true" className="shrink-0 text-white/40">
                      &rarr;
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <form action={createBrandProject} className="flex gap-2">
            <input type="hidden" name="client_id" value={clientId} />
            <input
              type="text"
              name="name"
              placeholder="New brand project, e.g. EDGE brand strategy"
              required
              className="flex-1 rounded-xl glass-field px-4 py-2.5 text-white placeholder:text-white/40 outline-none"
            />
            <SubmitButton
              className="rounded-xl glass px-5 py-2.5 font-medium text-white"
            >
              Create project
            </SubmitButton>
          </form>
        </section>
      </div>
    </main>
  );
}
