import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Session } from "@/lib/types";
import { createSession } from "../../actions";

export default async function ClientPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;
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

  return (
    <main className="relative min-h-screen bg-ink px-8 pb-16 pt-20 text-white">
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-8">
        <div>
          <Link href="/facilitator" className="text-sm text-white/50 hover:text-white/75">
            &larr; Clients
          </Link>
          <h1 className="font-display text-4xl">{client.name}</h1>
        </div>

        <form action={createSession} className="flex gap-2">
          <input type="hidden" name="client_id" value={clientId} />
          <input
            type="text"
            name="name"
            placeholder="New session name"
            required
            className="flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
          />
          <button
            type="submit"
            className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white transition hover:bg-brand-dark"
          >
            Create session
          </button>
        </form>

        {sessions?.length === 0 && (
          <p className="text-white/50">No sessions yet — create one above.</p>
        )}

        <ul className="flex flex-col gap-2">
          {(sessions as Session[] | null)?.map((session) => (
            <li key={session.id}>
              <Link
                href={`/facilitator/sessions/${session.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 transition hover:border-white/30 hover:bg-white/[0.06]"
              >
                <span>{session.name}</span>
                <span
                  className={`text-xs font-semibold uppercase tracking-wide ${
                    session.status === "open" ? "text-brand" : "text-white/40"
                  }`}
                >
                  {session.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
