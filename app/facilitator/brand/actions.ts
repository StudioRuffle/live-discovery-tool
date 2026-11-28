"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractText, isAcceptedFile, MAX_UPLOAD_BYTES } from "@/lib/brand/extract";
import { fetchLink } from "@/lib/brand/fetch-link";
import { requireFacilitator } from "../actions";

const BUCKET = "brand-documents";
const KINDS = ["transcript", "audit", "other"] as const;
type DocKind = (typeof KINDS)[number];

export async function createBrandProject(formData: FormData) {
  await requireFacilitator();
  const clientId = String(formData.get("client_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!clientId || !name) return;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("brand_projects")
    .insert({ client_id: clientId, name })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Couldn't create the project");

  redirect(`/facilitator/brand/${data.id}`);
}

export async function deleteBrandProject(formData: FormData) {
  await requireFacilitator();
  const projectId = String(formData.get("project_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  if (!projectId) return;

  const supabase = createAdminClient();
  // Storage objects don't cascade with the rows, so sweep them first.
  const { data: docs, error: docsError } = await supabase
    .from("brand_documents")
    .select("storage_path")
    .eq("project_id", projectId);
  if (docsError) throw new Error(docsError.message);
  const paths = (docs ?? []).map((d) => d.storage_path as string).filter(Boolean);
  // The project's brand look: its settings file and any uploaded fonts.
  for (const folder of [`${projectId}/theme`, `${projectId}/theme/fonts`]) {
    const { data: files } = await supabase.storage.from(BUCKET).list(folder);
    for (const f of files ?? []) if (f.id) paths.push(`${folder}/${f.name}`);
  }
  if (paths.length > 0) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) throw new Error(error.message);
  }

  const { error } = await supabase.from("brand_projects").delete().eq("id", projectId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/clients/${clientId}`);
  redirect(`/facilitator/clients/${clientId}`);
}

// Replaces the project's session list with exactly what was ticked.
export async function saveProjectSessions(formData: FormData) {
  await requireFacilitator();
  const projectId = String(formData.get("project_id") ?? "");
  if (!projectId) return;
  const sessionIds = formData.getAll("session_id").map(String).filter(Boolean);

  const supabase = createAdminClient();
  const { error: delError } = await supabase.from("brand_project_sessions").delete().eq("project_id", projectId);
  if (delError) throw new Error(delError.message);
  if (sessionIds.length > 0) {
    const { error } = await supabase
      .from("brand_project_sessions")
      .insert(sessionIds.map((session_id) => ({ project_id: projectId, session_id })));
    if (error) throw new Error(error.message);
  }

  revalidatePath(`/facilitator/brand/${projectId}`);
}

// Step 1 of an upload: hand the browser a one-off signed URL so the file goes
// straight to Storage. Going through a server action instead would hit its
// 1MB body limit, and brand audits are routinely many MB.
export async function createDocumentUpload(input: { projectId: string; fileName: string; size: number }) {
  await requireFacilitator();
  if (!isAcceptedFile(input.fileName)) {
    throw new Error("That file type isn't supported. Use .txt, .md, .vtt, .srt, .docx or .pdf.");
  }
  if (input.size > MAX_UPLOAD_BYTES) throw new Error("That file is over the 50MB limit.");

  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const path = `${input.projectId}/${crypto.randomUUID()}-${safeName}`;
  const supabase = createAdminClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Couldn't start the upload");
  return { path, token: data.token };
}

// Step 2: the file is in Storage; read it back, pull the text out and
// record it against the project.
export async function registerDocument(input: {
  projectId: string;
  kind: string;
  label: string;
  fileName: string;
  mimeType: string;
  size: number;
  path: string;
}) {
  await requireFacilitator();
  const kind = KINDS.includes(input.kind as DocKind) ? (input.kind as DocKind) : "other";
  const supabase = createAdminClient();

  const { data: file, error: dlError } = await supabase.storage.from(BUCKET).download(input.path);
  if (dlError || !file) throw new Error(dlError?.message ?? "The uploaded file couldn't be read back");

  let text: string | null = null;
  let wordCount: number | null = null;
  let note: string | null = null;
  try {
    const extracted = await extractText(input.fileName, new Uint8Array(await file.arrayBuffer()));
    text = extracted.text;
    wordCount = extracted.wordCount;
    if (!extracted.text) note = "No text found in this file. If it's a scanned PDF, it'll need to be run through OCR first.";
  } catch (e) {
    note = e instanceof Error ? e.message : "Couldn't read the text from this file.";
  }

  const { error } = await supabase.from("brand_documents").insert({
    project_id: input.projectId,
    kind,
    label: input.label.trim() || input.fileName,
    file_name: input.fileName,
    mime_type: input.mimeType || null,
    storage_path: input.path,
    size_bytes: input.size,
    extracted_text: text,
    word_count: wordCount,
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([input.path]);
    throw new Error(error.message);
  }

  revalidatePath(`/facilitator/brand/${input.projectId}`);
  return { note, wordCount };
}

export async function deleteDocument(formData: FormData) {
  await requireFacilitator();
  const documentId = String(formData.get("document_id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  if (!documentId) return;

  const supabase = createAdminClient();
  const { data: doc, error: fetchError } = await supabase
    .from("brand_documents")
    .select("storage_path")
    .eq("id", documentId)
    .single();
  if (fetchError || !doc) throw new Error(fetchError?.message ?? "Document not found");

  // Web links have no stored file.
  if (doc.storage_path) {
    const { error: removeError } = await supabase.storage.from(BUCKET).remove([doc.storage_path as string]);
    if (removeError) throw new Error(removeError.message);
  }
  const { error } = await supabase.from("brand_documents").delete().eq("id", documentId);
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/brand/${projectId}`);
}

// A web page as a source. There's no file to store, so the row keeps the
// address in file_name, an empty storage_path and a "link" mime type, which is
// how the rest of the app tells it from an upload.
export async function addWebLink(input: { projectId: string; url: string; kind: string; label: string; crawl?: boolean }) {
  await requireFacilitator();
  const kind = KINDS.includes(input.kind as DocKind) ? (input.kind as DocKind) : "other";
  const fetched = await fetchLink(input.url, { crawl: input.crawl });

  const supabase = createAdminClient();
  const { error } = await supabase.from("brand_documents").insert({
    project_id: input.projectId,
    kind,
    label: input.label.trim() || fetched.title || new URL(fetched.url).hostname,
    file_name: fetched.url,
    mime_type: "link",
    storage_path: "",
    size_bytes: null,
    extracted_text: fetched.text || null,
    word_count: fetched.wordCount,
  });
  if (error) throw new Error(error.message);

  revalidatePath(`/facilitator/brand/${input.projectId}`);
  return { note: fetched.note, wordCount: fetched.wordCount, pages: fetched.pages };
}
