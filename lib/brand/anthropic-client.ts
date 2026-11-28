import Anthropic from "@anthropic-ai/sdk";

// Reads ANTHROPIC_API_KEY from the environment. Some organisations have keys
// that aren't tied to one workspace; those also need ANTHROPIC_WORKSPACE_ID
// (an id, not a secret) sent with every request.
export function createAnthropic(): Anthropic {
  const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
  return new Anthropic(workspaceId ? { defaultHeaders: { "anthropic-workspace-id": workspaceId } } : {});
}
