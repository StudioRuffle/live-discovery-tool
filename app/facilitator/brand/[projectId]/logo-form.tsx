"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createLogoUpload, finishLogoUpload, removeLogo } from "../logo-actions";

// The client's logo for the top bar of their strategy page. Works for both the
// brandless and the branded page.
export function LogoForm({ projectId, hasLogo }: { projectId: string; hasLogo: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0); // bumps the preview after a change
  const [present, setPresent] = useState(hasLogo);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const { path, token } = await createLogoUpload({ projectId, fileName: file.name, size: file.size });
      const { error } = await createClient().storage.from("brand-documents").uploadToSignedUrl(path, token, file);
      if (error) throw new Error(error.message);
      const done = await finishLogoUpload({ projectId, path });
      if (!done.ok) throw new Error(done.error ?? "Couldn't save the logo.");
      setPresent(true);
      setVersion((v) => v + 1);
      setMessage({ tone: "ok", text: `Saved ${file.name}.` });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Upload failed." });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove() {
    if (!confirm("Remove the client logo? The top bar goes back to the brand name.")) return;
    setBusy(true);
    setMessage(null);
    const r = await removeLogo(projectId);
    setBusy(false);
    if (r.ok) {
      setPresent(false);
      setMessage({ tone: "ok", text: "Logo removed." });
      router.refresh();
    } else setMessage({ tone: "error", text: r.error ?? "Couldn't remove it." });
  }

  return (
    <div className="flex flex-col gap-3">
      {present && (
        <div className="flex h-20 w-fit items-center rounded-xl border border-white/15 bg-black px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/facilitator/brand/${projectId}/logo?v=${version}`} alt="Client logo" className="max-h-12 w-auto max-w-[220px] object-contain" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className={`cursor-pointer rounded-xl glass px-5 py-2.5 font-medium text-white ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {busy ? "Working…" : present ? "Replace logo" : "Upload logo"}
          <input ref={fileRef} type="file" accept=".png,.svg,.webp,.jpg,.jpeg,image/png,image/svg+xml,image/webp,image/jpeg" className="sr-only" disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
        </label>
        {present && (
          <button type="button" onClick={remove} disabled={busy} className="text-sm text-white/55 underline hover:text-white disabled:opacity-50">
            Remove
          </button>
        )}
        {message && <span className={`text-sm ${message.tone === "error" ? "text-red-300" : "text-emerald-300"}`}>{message.text}</span>}
      </div>
    </div>
  );
}
