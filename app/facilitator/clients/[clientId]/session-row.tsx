"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { renameSession, setSessionArchived } from "../../actions";
import { DeleteSessionButton } from "./delete-session-button";

// One session in a client's list: the link into the session, its status,
// and Rename / Delete. Renaming happens in place - the row swaps to a small
// form, so there's no separate page to visit.
export function SessionRow({
  clientId,
  sessionId,
  name,
  status,
}: {
  clientId: string;
  sessionId: string;
  name: string;
  status: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const isArchived = status === "closed";

  async function handleArchive() {
    setArchiving(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("archived", isArchived ? "0" : "1");
    try {
      await setSessionArchived(formData);
      router.refresh();
    } finally {
      setArchiving(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (trimmed === name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("name", trimmed);
    try {
      await renameSession(formData);
      router.refresh();
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <li className="rounded-xl border border-brand/50 bg-white/[0.05]">
        <form onSubmit={handleSave} className="flex items-center gap-2 px-3 py-2.5">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(name);
                setEditing(false);
              }
            }}
            aria-label="Session name"
            autoFocus
            required
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg glass-field px-3 py-1.5 text-white outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="group shrink-0 rounded-xl glass-btn px-4 py-1.5 text-sm font-medium disabled:opacity-50"
          ><span className="inline-flex items-center gap-3">{saving ? "Saving…" : "Save"}<ArrowIcon direction="right" /></span></button>
          <button
            type="button"
            onClick={() => {
              setDraft(name);
              setEditing(false);
            }}
            className="shrink-0 px-2 text-sm text-white/50 hover:text-white/80"
          >
            Cancel
          </button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 rounded-xl glass">
      <Link href={`/facilitator/sessions/${sessionId}`} className="flex flex-1 items-center justify-between gap-3 px-4 py-3">
        <span>{name}</span>
        <span
          className={`text-xs font-semibold uppercase tracking-wide ${
            status === "open" ? "text-brand" : "text-white/40"
          }`}
        >
          {isArchived ? "archived" : status}
        </span>
      </Link>
      <button
        type="button"
        onClick={() => {
          setDraft(name);
          setEditing(true);
        }}
        aria-label={`Rename ${name}`}
        className="shrink-0 text-sm text-white/40 hover:text-white/80"
      >
        Rename
      </button>
      <button
        type="button"
        onClick={handleArchive}
        disabled={archiving}
        aria-label={`${isArchived ? "Unarchive" : "Archive"} ${name}`}
        className="shrink-0 text-sm text-white/40 hover:text-white/80 disabled:pointer-events-none disabled:opacity-40"
      >
        {archiving ? (isArchived ? "Unarchiving…" : "Archiving…") : isArchived ? "Unarchive" : "Archive"}
      </button>
      <DeleteSessionButton clientId={clientId} sessionId={sessionId} sessionName={name} />
    </li>
  );
}
