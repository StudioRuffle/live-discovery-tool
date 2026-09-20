"use client";

import { useState } from "react";
import Link from "next/link";
import type { Client } from "@/lib/types";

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
        className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
      />

      {clients.length === 0 && (
        <p className="text-white/50">No clients yet — add one above.</p>
      )}
      {clients.length > 0 && filtered.length === 0 && (
        <p className="text-white/50">No clients match &ldquo;{query}&rdquo;.</p>
      )}

      <ul className="flex flex-col gap-2">
        {filtered.map((client) => (
          <li key={client.id}>
            <Link
              href={`/facilitator/clients/${client.id}`}
              className="block rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 transition hover:border-white/30 hover:bg-white/[0.06]"
            >
              {client.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
