"use client";

import { SubmitButton } from "@/components/submit-button";

export function DeleteDraftButton() {
  return (
    <SubmitButton
      onClick={(e) => {
        if (!confirm("Delete this draft and everything written or edited in it? This can't be undone.")) e.preventDefault();
      }}
      className="text-sm text-white/40 hover:text-red-400"
    >
      Delete draft
    </SubmitButton>
  );
}
