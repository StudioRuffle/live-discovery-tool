"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { FONT_TYPES, GOOGLE_FAMILY, fontExt, normaliseTheme, themeFolder, themePath, type FontSlot, type Theme } from "@/lib/brand/theme";
import { requireFacilitator } from "../actions";

const BUCKET = "brand-documents";
const MAX_FONT_BYTES = 5 * 1024 * 1024;
const WEIGHTS = "300,400,500,600,700,800,900";

// Checks a family really exists on Google Fonts and returns the stylesheet to
// load it. The older css endpoint quietly skips weights a family doesn't have,
// so one address works for any family. Only the font's name is sent.
export async function checkGoogleFont(
  input: string
): Promise<{ ok: true; family: string; googleUrl: string } | { ok: false; error: string }> {
  await requireFacilitator();
  const family = input.trim().replace(/\s+/g, " ");
  if (!GOOGLE_FAMILY.test(family)) return { ok: false, error: "Type the font's name as it appears on Google Fonts, e.g. Playfair Display." };
  const googleUrl = `https://fonts.googleapis.com/css?family=${encodeURIComponent(family).replace(/%20/g, "+")}:${WEIGHTS}&display=swap`;
  try {
    const res = await fetch(googleUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, error: `Google Fonts doesn't have a font called "${family}". Check the spelling.` };
    return { ok: true, family, googleUrl };
  } catch {
    return { ok: false, error: "Couldn't reach Google Fonts to check that. Try again." };
  }
}

// Step 1 of a font upload: a one-off address to send the file straight to
// storage (a server action would hit its 1MB body limit on bigger fonts).
export async function createFontUpload(input: { projectId: string; slot: FontSlot; fileName: string; size: number }) {
  await requireFacilitator();
  if (!FONT_TYPES[fontExt(input.fileName)]) throw new Error("Use a .woff2, .woff, .ttf or .otf font file.");
  if (input.size > MAX_FONT_BYTES) throw new Error("That font file is over 5MB.");
  if (input.slot !== "display" && input.slot !== "body") throw new Error("Unknown font slot.");
  const safe = input.fileName.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const path = `${themeFolder(input.projectId)}/fonts/${input.slot}-${crypto.randomUUID()}-${safe}`;
  const supabase = createAdminClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Couldn't start the upload");
  return { path, token: data.token };
}

async function removeUnusedFonts(projectId: string, keep: string[]) {
  const supabase = createAdminClient();
  const folder = `${themeFolder(projectId)}/fonts`;
  const { data } = await supabase.storage.from(BUCKET).list(folder);
  const stale = (data ?? []).map((f) => `${folder}/${f.name}`).filter((p) => !keep.includes(p));
  if (stale.length) await supabase.storage.from(BUCKET).remove(stale);
}

export async function saveTheme(projectId: string, raw: Theme): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  for (const key of ["bg", "text", "accent"] as const) {
    if (!/^#[0-9a-fA-F]{6}$/.test(String(raw[key]))) return { ok: false, error: `The ${key === "bg" ? "background" : key} colour needs to be a full hex code like #3f0315.` };
  }
  const theme = normaliseTheme(raw);
  for (const slot of ["display", "body"] as const) {
    if (raw[slot]?.kind === "upload" && theme[slot].kind !== "upload") return { ok: false, error: `The ${slot} font file wasn't accepted. Upload it again.` };
    if (theme[slot].kind === "upload" && !theme[slot].file?.startsWith(`${projectId}/theme/fonts/`)) return { ok: false, error: "That font file doesn't belong to this project." };
  }
  const supabase = createAdminClient();
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(themePath(projectId), new Blob([JSON.stringify(theme)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  if (error) return { ok: false, error: error.message };
  await removeUnusedFonts(projectId, [theme.display.file, theme.body.file].filter((f): f is string => Boolean(f)));
  revalidatePath(`/facilitator/brand/${projectId}`);
  return { ok: true };
}

export async function resetTheme(projectId: string): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  const supabase = createAdminClient();
  await removeUnusedFonts(projectId, []);
  const { error } = await supabase.storage.from(BUCKET).remove([themePath(projectId)]);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/facilitator/brand/${projectId}`);
  return { ok: true };
}
