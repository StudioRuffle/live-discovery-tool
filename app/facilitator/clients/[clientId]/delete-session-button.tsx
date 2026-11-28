"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteSessionAction } from "../../actions";

export function DeleteSessionButton({
  clientId,
  sessionId,
  sessionName,
}: {
  clientId: string;
  sessionId: string;
  sessionName: string;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (
      !confirm(
        `Move "${sessionName}" to the Trash? You can restore it from the Trash for 24 hours, then it's deleted for good.`
      )
    ) {
      return;
    }
    setDeleting(true);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    formData.set("client_id", clientId);
    try {
      await deleteSessionAction(formData);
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
      aria-label={`Delete ${sessionName}`}
      className="mr-3 shrink-0 text-sm text-white/40 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40"
    >
      {deleting ? "Deleting…" : "Delete"}
    </button>
  );
}
