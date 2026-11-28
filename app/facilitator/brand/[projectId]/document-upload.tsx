"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createDocumentUpload, registerDocument } from "../actions";

const KIND_OPTIONS = [
  { value: "transcript", label: "Chat transcript" },
  { value: "audit", label: "Brand audit" },
  { value: "other", label: "Other" },
];

export function DocumentUpload({ projectId }: { projectId: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState("transcript");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMessage({ tone: "error", text: "Choose a file first." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { path, token } = await createDocumentUpload({ projectId, fileName: file.name, size: file.size });
      const { error } = await createClient().storage.from("brand-documents").uploadToSignedUrl(path, token, file);
      if (error) throw new Error(error.message);
      const result = await registerDocument({
        projectId,
        kind,
        label: label || file.name.replace(/\.[^.]+$/, ""),
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        path,
      });
      setMessage(
        result.note
          ? { tone: "error", text: `Uploaded, but: ${result.note}` }
          : { tone: "ok", text: `Uploaded. Read ${result.wordCount?.toLocaleString()} words.` }
      );
      setLabel("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Upload failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl glass-still p-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label="What kind of document"
          className="rounded-xl glass-field px-3 py-2.5 text-white outline-none"
        >
          {KIND_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Name, e.g. Kickoff call 12 Oct"
          className="flex-1 rounded-xl glass-field px-4 py-2.5 text-white placeholder:text-white/40 outline-none"
        />
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".txt,.md,.vtt,.srt,.docx,.pdf"
        aria-label="File to upload"
        className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white hover:file:bg-white/15"
      />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="group rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50"
        ><span className="inline-flex items-center gap-3">{busy ? "Uploading…" : "Upload"}<ArrowIcon direction="right" /></span></button>
        <span role="status" className={`text-sm ${message?.tone === "error" ? "text-red-300" : "text-white/60"}`}>
          {message?.text}
        </span>
      </div>
      <p className="text-xs text-white/40">.txt, .md, .vtt, .srt, .docx or .pdf, up to 50MB.</p>
    </form>
  );
}
