import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_THEME, FONT_TYPES, fontExt, normaliseTheme, themePath, type FontSlot, type Theme } from "./theme";

const BUCKET = "brand-documents";

export async function loadTheme(supabase: SupabaseClient, projectId: string): Promise<Theme> {
  try {
    const { data } = await supabase.storage.from(BUCKET).download(themePath(projectId));
    if (!data) return DEFAULT_THEME;
    return normaliseTheme(JSON.parse(await data.text()));
  } catch {
    return DEFAULT_THEME;
  }
}

// Streams an uploaded font for a project, or null if there isn't one in that slot.
export async function fontResponse(supabase: SupabaseClient, projectId: string, slot: FontSlot): Promise<Response | null> {
  const theme = await loadTheme(supabase, projectId);
  const f = theme[slot];
  if (f.kind !== "upload" || !f.file || !f.file.startsWith(`${projectId}/theme/fonts/`)) return null;
  const { data } = await supabase.storage.from(BUCKET).download(f.file);
  if (!data) return null;
  return new Response(await data.arrayBuffer(), {
    headers: { "Content-Type": FONT_TYPES[fontExt(f.file)] ?? "application/octet-stream", "Cache-Control": "public, max-age=300" },
  });
}
