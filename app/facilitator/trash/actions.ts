"use server";

import { revalidatePath } from "next/cache";
import { requireFacilitator } from "../actions";
import { purgeNow, restoreFromTrash } from "@/lib/trash";

export async function restoreTrashAction(key: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  await requireFacilitator();
  try {
    const restored = await restoreFromTrash(key);
    revalidatePath("/facilitator");
    revalidatePath("/facilitator/trash");
    if (restored.clientId) revalidatePath(`/facilitator/clients/${restored.clientId}`);
    revalidatePath(`/facilitator/sessions/${restored.sessionId}`);
    return { ok: true, message: `"${restored.name}" is back.` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't restore it." };
  }
}

export async function deleteForeverAction(key: string): Promise<{ ok: boolean; error?: string }> {
  await requireFacilitator();
  try {
    await purgeNow(key);
    revalidatePath("/facilitator/trash");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't delete it." };
  }
}
