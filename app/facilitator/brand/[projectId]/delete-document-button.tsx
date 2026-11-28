"use client";

import { deleteDocument } from "../actions";
import { SubmitButton } from "@/components/submit-button";

export function DeleteDocumentButton({ documentId, projectId }: { documentId: string; projectId: string }) {
  return (
    <form
      action={deleteDocument}
      onSubmit={(e) => {
        if (!confirm("Delete this document? The file and its text are removed. This can't be undone.")) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="document_id" value={documentId} />
      <input type="hidden" name="project_id" value={projectId} />
      <SubmitButton className="text-sm text-white/40 hover:text-red-400">
        Delete
      </SubmitButton>
    </form>
  );
}
