"use client";

import { deleteBrandProject } from "../actions";
import { SubmitButton } from "@/components/submit-button";

export function DeleteProjectButton({ projectId, clientId }: { projectId: string; clientId: string }) {
  return (
    <form
      action={deleteBrandProject}
      onSubmit={(e) => {
        if (
          !confirm(
            "Delete this brand project? Its uploaded documents will be deleted too. The sessions and their answers are not touched."
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="client_id" value={clientId} />
      <SubmitButton className="text-sm text-white/40 hover:text-red-400">
        Delete project
      </SubmitButton>
    </form>
  );
}
