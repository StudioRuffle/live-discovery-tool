"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Client } from "@/lib/types";
import { deleteClientAction } from "./actions";

// Client-side name filter over the already-fetched client list - the list
// is small (facilitator's own client roster), so no server round-trip is
// worth adding for this.
export function ClientsList({ clients }: { clients: Client[] }) {
  const [query, setQuery] = useState("");

  const filtered = clients.filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="flex flex-col gap-4">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search clients"
        aria-label="Search clients"
        className="rounded-xl glass-field px-4 py-2.5 text-white placeholder:text-white/40 outline-none"
      />

      {clients.length === 0 && (
        <p className="text-white/50">No clients yet — add one above.</p>
      )}
      {clients.length > 0 && filtered.length === 0 && (
        <p className="text-white/50">No clients match &ldquo;{query}&rdquo;.</p>
      )}

      <ul className="flex flex-col gap-2">
        {filtered.map((client) => (
          <li
            key={client.id}
            className="flex items-center gap-2 rounded-xl glass"
          >
            <Link href={`/facilitator/clients/${client.id}`} className="block flex-1 px-4 py-3">
              {client.name}
            </Link>
            <DeleteClientButton clientId={client.id} clientName={client.name} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeleteClientButton({ clientId, clientName }: { clientId: string; clientName: string }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (
      !confirm(
        `Delete "${clientName}"? This removes every session, discovery, exercise and response under it, plus any uploaded images. This can't be undone.`
      )
    ) {
      return;
    }
    setDeleting(true);
    const formData = new FormData();
    formData.set("client_id", clientId);
    try {
      await deleteClientAction(formData);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      aria-label={`Delete ${clientName}`}
      className="mr-3 shrink-0 text-sm text-white/40 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40"
    >
      {deleting ? "Deleting…" : "Delete"}
    </button>
  );
}
