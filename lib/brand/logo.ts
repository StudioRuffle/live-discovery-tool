import type { SupabaseClient } from "@supabase/supabase-js";

// A client's logo, shown in the top bar of their strategy page (brandless or
// branded). One logo per project, kept in the private brand-documents bucket
// under <projectId>/logo/. The client page reads it through a route that checks
// the share link, so the file itself is never public.

export const LOGO_BUCKET = "brand-documents";
export const MAX_LOGO_BYTES = 3 * 1024 * 1024;
export const LOGO_TYPES: Record<string, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export const logoFolder = (projectId: string) => `${projectId}/logo`;
export const logoExt = (fileName: string) => (/\.([a-z0-9]+)$/i.exec(fileName)?.[1] ?? "").toLowerCase();

// The path of the project's logo, or null if it has none.
export async function findLogo(supabase: SupabaseClient, projectId: string): Promise<string | null> {
  const folder = logoFolder(projectId);
  const { data } = await supabase.storage.from(LOGO_BUCKET).list(folder, { sortBy: { column: "created_at", order: "desc" } });
  const file = (data ?? []).find((f) => LOGO_TYPES[logoExt(f.name)]);
  return file ? `${folder}/${file.name}` : null;
}

export async function logoResponse(supabase: SupabaseClient, projectId: string): Promise<Response | null> {
  const path = await findLogo(supabase, projectId);
  if (!path) return null;
  const { data } = await supabase.storage.from(LOGO_BUCKET).download(path);
  if (!data) return null;
  return new Response(await data.arrayBuffer(), {
    headers: {
      "Content-Type": LOGO_TYPES[logoExt(path)] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      // An SVG is only ever shown as an image, but make sure nothing in it can run if opened directly.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
