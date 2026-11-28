import Link from "next/link";
import { hoursLeft, listTrash } from "@/lib/trash";
import { TrashList, type TrashRow } from "./trash-list";

export const dynamic = "force-dynamic";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default async function TrashPage() {
  const items = await listTrash();
  const rows: TrashRow[] = items.map((m) => ({
    key: m.key,
    kind: m.kind,
    name: m.name,
    where: m.kind === "session" ? (m.clientName ?? "A client") : [m.clientName, m.sessionName].filter(Boolean).join(" · ") || "A session",
    summary:
      m.kind === "session"
        ? `${plural(m.counts.discoveries, "discovery").replace("discoverys", "discoveries")}, ${plural(m.counts.responses, "answer")}`
        : `${plural(m.counts.exercises, "item")}, ${plural(m.counts.responses, "answer")}`,
    hoursLeft: hoursLeft(m),
  }));

  return (
    <main className="relative min-h-screen px-8 pb-16 pt-20 text-white">
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-8">
        <div className="flex flex-col gap-2">
          <Link href="/facilitator" className="text-sm text-white/50 hover:text-white">← Clients</Link>
          <h1 className="headline text-4xl">Trash</h1>
          <p className="text-white/60">Deleted sessions and discoveries stay here for 24 hours, then they&apos;re removed for good.</p>
        </div>
        <TrashList rows={rows} />
      </div>
    </main>
  );
}
