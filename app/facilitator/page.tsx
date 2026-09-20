import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Client } from "@/lib/types";
import { createClientRecord } from "./actions";
import { ClientsList } from "./clients-list";

// PIN-gated live dashboard - never statically prerender it. (Also sidesteps
// Netlify not exposing --secret env vars at build time, which would break
// prerendering here anyway since this reads the service-role key.)
export const dynamic = "force-dynamic";

const RECENT_DISCOVERIES_LIMIT = 5;

interface RecentSession {
  id: string;
  name: string;
  clients: { name: string } | null;
}

export default async function FacilitatorHome() {
  const supabase = createAdminClient();
  const [{ data: clients, error }, { data: recentSessions, error: recentError }] =
    await Promise.all([
      supabase.from("clients").select("*").order("created_at", { ascending: false }),
      supabase
        .from("sessions")
        .select("id, name, clients(name)")
        .order("created_at", { ascending: false })
        .limit(RECENT_DISCOVERIES_LIMIT),
    ]);

  if (error) throw new Error(error.message);
  if (recentError) throw new Error(recentError.message);

  return (
    <main className="relative min-h-screen bg-ink px-8 pb-16 pt-20 text-white">
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-10">
        <h1 className="font-display text-4xl">Clients</h1>

        <form action={createClientRecord} className="flex gap-2">
          <input
            type="text"
            name="name"
            placeholder="New client name"
            required
            className="flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
          <button
            type="submit"
            className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white transition hover:bg-brand-dark"
          >
            Add New Client
          </button>
        </form>

        {recentSessions && recentSessions.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">
              Recent Discoveries
            </h2>
            <ul className="flex flex-col gap-2">
              {(recentSessions as unknown as RecentSession[]).map((session) => (
                <li key={session.id}>
                  <Link
                    href={`/facilitator/sessions/${session.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 transition hover:border-white/30 hover:bg-white/[0.06]"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{session.name}</span>
                      {session.clients?.name && (
                        <span className="text-white/50"> · {session.clients.name}</span>
                      )}
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-white/40">
                      &rarr;
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">
            All Clients
          </h2>
          <ClientsList clients={(clients as Client[] | null) ?? []} />
        </section>
      </div>
    </main>
  );
}
