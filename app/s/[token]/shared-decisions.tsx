"use client";

import { DecisionsView, type Look, type ViewData } from "@/components/decisions/decisions-view";
import { useComments } from "@/components/decisions/comments";
import type { StrategyComment } from "@/lib/brand/comments";
import { addSharedComment, listSharedComments } from "./comment-actions";

// The client's page, with commenting wired to the private link.
export function SharedDecisions({ token, initialComments, ...view }: { token: string; initialComments: StrategyComment[] | null; data: ViewData; look: Look; logoUrl?: string }) {
  const comments = useComments(
    initialComments,
    {
      list: () => listSharedComments(token),
      add: (target, body, author) => addSharedComment({ token, target, body, author }),
    },
    false
  );
  return <DecisionsView {...view} nav comments={comments} />;
}
