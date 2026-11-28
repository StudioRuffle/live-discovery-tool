"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  closeSession,
  duplicateSession,
  renameSession,
  resetSessionResponses,
} from "../../actions";
import type { Client, SessionStatus } from "@/lib/types";

export function SessionActions({
  sessionId,
  sessionName,
  status,
  clients,
  currentClientId,
}: {
  sessionId: string;
  sessionName: string;
  status: SessionStatus;
  clients: Client[];
  currentClientId: string;
}) {
  const router = useRouter();
  const [resetting, setResetting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [showDuplicateForm, setShowDuplicateForm] = useState(false);
  const [showRenameForm, setShowRenameForm] = useState(false);
  const [renameDraft, setRenameDraft] = useState(sessionName);
  const [renaming, setRenaming] = useState(false);
  const [duplicateName, setDuplicateName] = useState(`${sessionName} (copy)`);
  const [duplicateClientId, setDuplicateClientId] = useState(currentClientId);

  async function handleReset() {
    if (
      !confirm(
        "Delete all attendee responses for this session? Exercise setup stays intact. This can't be undone."
      )
    ) {
      return;
    }
    setResetting(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    try {
      await resetSessionResponses(formData);
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  async function handleClose() {
    if (
      !confirm(
        "Close this session? Attendees will no longer be able to join or submit. You can still view results anytime."
      )
    ) {
      return;
    }
    setClosing(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    try {
      await closeSession(formData);
      router.refresh();
    } finally {
      setClosing(false);
    }
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    if (trimmed === sessionName) {
      setShowRenameForm(false);
      return;
    }
    setRenaming(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("name", trimmed);
    try {
      await renameSession(formData);
      router.refresh();
      setShowRenameForm(false);
    } finally {
      setRenaming(false);
    }
  }

  async function handleDuplicate(e: React.FormEvent) {
    e.preventDefault();
    if (!duplicateName.trim()) return;
    setDuplicating(true);
    const formData = new FormData();
    formData.set("source_session_id", sessionId);
    formData.set("client_id", duplicateClientId);
    formData.set("name", duplicateName.trim());
    try {
      await duplicateSession(formData);
    } finally {
      setDuplicating(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-3">
      <div className="flex flex-wrap justify-end gap-2">
        {status === "open" && (
          <button
            onClick={handleClose}
            disabled={closing}
            className="rounded-xl glass px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {closing ? "Closing…" : "Close session"}
          </button>
        )}
        <button
          onClick={handleReset}
          disabled={resetting}
          className="rounded-xl border border-red-400/60 px-3 py-1.5 text-xs font-semibold text-red-300 transition hover:border-red-400 disabled:opacity-50"
        >
          {resetting ? "Resetting…" : "Reset responses"}
        </button>
        <button
          onClick={() => {
            setRenameDraft(sessionName);
            setShowRenameForm((v) => !v);
          }}
          className="rounded-xl glass px-3 py-1.5 text-xs font-semibold text-white"
        >
          Rename
        </button>
        <button
          onClick={() => setShowDuplicateForm((v) => !v)}
          className="rounded-xl glass px-3 py-1.5 text-xs font-semibold text-white"
        >
          Duplicate session
        </button>
      </div>

      {showRenameForm && (
        <form onSubmit={handleRename} className="flex w-full max-w-sm items-center gap-2">
          <input
            type="text"
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            aria-label="Session name"
            autoFocus
            required
            maxLength={120}
            className="min-w-0 flex-1 rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
          />
          <button
            type="submit"
            disabled={renaming}
            className="group shrink-0 rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50"
          ><span className="inline-flex items-center gap-3">{renaming ? "Saving…" : "Save"}<ArrowIcon direction="right" /></span></button>
        </form>
      )}

      {showDuplicateForm && (
        <form onSubmit={handleDuplicate} className="flex w-full max-w-sm flex-col gap-2">
          <input
            type="text"
            value={duplicateName}
            onChange={(e) => setDuplicateName(e.target.value)}
            required
            className="rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
          />
          <select
            value={duplicateClientId}
            onChange={(e) => setDuplicateClientId(e.target.value)}
            className="rounded-xl glass-field px-3 py-2 text-sm text-white outline-none"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={duplicating}
            className="group rounded-xl glass-btn px-4 py-2 text-sm font-medium disabled:opacity-50"
          ><span className="inline-flex items-center gap-3">{duplicating ? "Duplicating…" : "Create copy"}<ArrowIcon direction="right" /></span></button>
        </form>
      )}
    </div>
  );
}
