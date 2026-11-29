"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { LOGO_BUCKET, LOGO_TYPES, MAX_LOGO_BYTES, logoExt, logoFolder } from "@/lib/brand/logo";
import { requireFacilitator } from "../actions";

// Step 1 of a logo upload: a one-off address to send the file straight to
// storage (a server action would hit its 1MB body limit on a bigger file).
export async function createLogoUpload(input: { projectId: string; fileName: string; size: number }) {
  await requireFacilitator();
  if (!LOGO_TYPES[logoExt(input.fileName)]) throw new Error("Use a .png, .svg, .webp or .jpg logo.");
  if (input.size > MAX_LOGO_BYTES) throw new Error("That logo file is over 3MB.");
  const safe = input.fileName.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const path = `${logoFolder(input.projectId)}/${crypto.randomUUID()}-${safe}`;
  const { data, error } = await createAdminClient().storage.from(LOGO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Couldn't start the upload");
  return { path, token: data.token };
}

// Step 2: once the new file is in, drop any older logo so a project holds one.
export async function finishLogoUpload(input: { projectId: string; path: string }): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  const folder = logoFolder(input.projectId);
  if (!input.path.startsWith(`${folder}/`)) return { ok: false, error: "That logo doesn't belong to this project." };
  const supabase = createAdminClient();
  const { data } = await supabase.storage.from(LOGO_BUCKET).list(folder);
  const stale = (data ?? []).map((f) => `${folder}/${f.name}`).filter((p) => p !== input.path);
  if (stale.length) await supabase.storage.from(LOGO_BUCKET).remove(stale);
  revalidatePath(`/facilitator/brand/${input.projectId}`);
  return { ok: true };
}

export async function removeLogo(projectId: string): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  const folder = logoFolder(projectId);
  const supabase = createAdminClient();
  const { data } = await supabase.storage.from(LOGO_BUCKET).list(folder);
  const all = (data ?? []).map((f) => `${folder}/${f.name}`);
  if (all.length) {
    const { error } = await supabase.storage.from(LOGO_BUCKET).remove(all);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath(`/facilitator/brand/${projectId}`);
  return { ok: true };
}
