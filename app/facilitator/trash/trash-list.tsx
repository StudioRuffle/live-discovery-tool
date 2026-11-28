"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteForeverAction, restoreTrashAction } from "./actions";

export interface TrashRow {
  key: string;
  kind: "session" | "discovery";
  name: string;
  where: string;
  summary: string;
  hoursLeft: number;
}

function timeLeft(hours: number): string {
  if (hours >= 1) return `${Math.floor(hours)} hour${Math.floor(hours) === 1 ? "" : "s"} left`;
  return `${Math.max(1, Math.round(hours * 60))} minutes left`;
}

export function TrashList({ rows }: { rows: TrashRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function restore(row: TrashRow) {
    setBusy(row.key);
    setNotice(null);
    const result = await restoreTrashAction(row.key);
    setNotice(result.ok ? { kind: "ok", text: result.message } : { kind: "error", text: result.error });
    setBusy(null);
    router.refresh();
  }

  async function forever(row: TrashRow) {
    if (!confirm(`Delete "${row.name}" for good? It can't be brought back after this.`)) return;
    setBusy(row.key);
    setNotice(null);
    const result = await deleteForeverAction(row.key);
    if (!result.ok) setNotice({ kind: "error", text: result.error ?? "Couldn't delete it." });
    setBusy(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm ${notice.kind === "ok" ? "glass-still text-white/85" : "bg-red-500/15 text-red-200"}`}>
          {notice.text}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-white/50">Nothing in the trash.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.key} className="glass-still flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
              <div className="min-w-0">
                <p className="flex items-center gap-3">
                  <span className="truncate text-lg font-medium">{row.name}</span>
                  <span className="shrink-0 rounded-lg bg-white/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-white/60">{row.kind}</span>
                </p>
                <p className="mt-1 text-sm text-white/50">
                  {row.where} · {row.summary} · <span className={row.hoursLeft < 3 ? "text-red-300" : ""}>{timeLeft(row.hoursLeft)}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4">
                <button
                  type="button"
                  onClick={() => restore(row)}
                  disabled={busy === row.key}
                  className="glass-btn rounded-xl px-5 py-2 text-sm font-medium disabled:opacity-50"
                >
                  {busy === row.key ? "Working…" : "Restore"}
                </button>
                <button
                  type="button"
                  onClick={() => forever(row)}
                  disabled={busy === row.key}
                  className="text-sm text-white/40 hover:text-red-400 disabled:opacity-40"
                >
                  Delete now
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
