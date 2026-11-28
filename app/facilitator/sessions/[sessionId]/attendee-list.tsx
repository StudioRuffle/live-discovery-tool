"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAttendee } from "../../actions";

// Everyone who has joined this session, each with a button that removes just
// that person and their answers - handy for clearing out a test run without
// touching anyone else's responses.
export function AttendeeList({
  sessionId,
  attendees,
}: {
  sessionId: string;
  attendees: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  if (attendees.length === 0) return null;

  async function remove(id: string, name: string) {
    if (!confirm(`Delete ${name} and all of their answers? Nobody else's answers are touched. This can't be undone.`)) {
      return;
    }
    setBusyId(id);
    const formData = new FormData();
    formData.set("attendee_id", id);
    formData.set("session_id", sessionId);
    try {
      await deleteAttendee(formData);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="headline text-xl">People ({attendees.length})</h2>
      <ul className="flex flex-wrap gap-2">
        {attendees.map((a) => (
          <li
            key={a.id}
            className="flex items-center gap-2 rounded-xl glass-still py-1.5 pl-3 pr-1.5 text-sm"
          >
            <span>{a.name}</span>
            <button
              type="button"
              onClick={() => remove(a.id, a.name)}
              disabled={busyId === a.id}
              className="rounded-lg glass px-2 py-0.5 text-xs font-semibold text-white/70 hover:text-white disabled:opacity-50"
              aria-label={`Delete ${a.name} and their answers`}
            >
              {busyId === a.id ? "Deleting…" : "Delete"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
