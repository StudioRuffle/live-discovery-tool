"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_THEME, themeCss, type FontChoice, type FontSlot, type Theme } from "@/lib/brand/theme";
import { checkGoogleFont, createFontUpload, resetTheme, saveTheme } from "../theme-actions";

const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
const COLOURS: { key: "bg" | "text" | "accent"; label: string; hint: string }[] = [
  { key: "bg", label: "Background", hint: "The main colour of the page" },
  { key: "text", label: "Text", hint: "Text on that background" },
  { key: "accent", label: "Accent", hint: "Numbers, buttons, highlights" },
];

export function BrandLookForm({ projectId, initial }: { projectId: string; initial: Theme }) {
  const router = useRouter();
  const [theme, setTheme] = useState<Theme>(initial);
  const [pending, setPending] = useState<Partial<Record<FontSlot, string>>>({}); // object URLs for fonts just picked
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const setFont = (slot: FontSlot, font: FontChoice) => setTheme((t) => ({ ...t, [slot]: font }));

  async function save() {
    setBusy(true);
    setMessage(null);
    const result = await saveTheme(projectId, theme);
    setBusy(false);
    if (result.ok) {
      setMessage({ tone: "ok", text: "Saved. Shared strategy pages for this project use it straight away." });
      router.refresh();
    } else setMessage({ tone: "error", text: result.error ?? "Couldn't save." });
  }

  async function reset() {
    if (!confirm("Go back to Studio Ruffle's own look for this project? Uploaded fonts are removed.")) return;
    setBusy(true);
    const result = await resetTheme(projectId);
    setBusy(false);
    if (result.ok) {
      setTheme(DEFAULT_THEME);
      setPending({});
      setMessage({ tone: "ok", text: "Back to the Studio Ruffle look." });
      router.refresh();
    } else setMessage({ tone: "error", text: result.error ?? "Couldn't reset." });
  }

  // Preview: the saved font file when there is one, otherwise the file just picked.
  const fontUrl = (slot: FontSlot) => pending[slot] ?? `/facilitator/brand/${projectId}/font/${slot}?v=${encodeURIComponent(theme[slot].file ?? "")}`;
  const { css, links } = themeCss(theme, fontUrl);
  const previewCss = css.replace(/main\.share/g, ".brand-preview");

  return (
    <div className="flex flex-col gap-5 rounded-xl glass-still p-4">
      <div className="grid gap-5 lg:grid-cols-2">
        <FontPicker projectId={projectId} slot="display" label="Headline font" value={theme.display} onChange={(f) => setFont("display", f)} onPicked={(url) => setPending((p) => ({ ...p, display: url }))} />
        <FontPicker projectId={projectId} slot="body" label="Body font" value={theme.body} onChange={(f) => setFont("body", f)} onPicked={(url) => setPending((p) => ({ ...p, body: url }))} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {COLOURS.map((c) => (
          <div key={c.key} className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-white">{c.label}</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={`${c.label} colour`}
                value={/^#[0-9a-fA-F]{6}$/.test(theme[c.key]) ? theme[c.key] : "#000000"}
                onChange={(e) => setTheme((t) => ({ ...t, [c.key]: e.target.value }))}
                className="h-10 w-12 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5"
              />
              <input
                type="text"
                aria-label={`${c.label} hex code`}
                value={theme[c.key]}
                maxLength={7}
                spellCheck={false}
                onChange={(e) => setTheme((t) => ({ ...t, [c.key]: e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}` }))}
                className="w-28 rounded-lg glass-field px-3 py-2 font-mono text-sm text-white outline-none"
              />
            </div>
            <span className="text-xs text-white/40">{c.hint}</span>
          </div>
        ))}
      </div>

      {/* Preview, in the chosen look */}
      {links.map((href) => (
        <link key={href} rel="stylesheet" href={href} />
      ))}
      <style>{previewCss}</style>
      <div
        className="brand-preview flex flex-col gap-3 rounded-xl border border-white/15 p-6"
        style={{ background: /^#[0-9a-fA-F]{6}$/.test(theme.bg) ? theme.bg : undefined, color: /^#[0-9a-fA-F]{6}$/.test(theme.text) ? theme.text : undefined, ["--color-brand" as string]: /^#[0-9a-fA-F]{6}$/.test(theme.accent) ? theme.accent : undefined }}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: theme.accent }}>
          Preview · Brand strategy
        </p>
        <p className="headline text-3xl sm:text-4xl">A strategy that sounds like you.</p>
        <p className="max-w-xl text-base leading-relaxed" style={{ opacity: 0.85 }}>
          This is how body text will look on the shared page, in the client&apos;s own font and colours.
        </p>
        <span className="mt-1 w-fit rounded-full px-4 py-1.5 text-sm font-semibold" style={{ background: theme.accent, color: theme.bg }}>
          Read more
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className="group rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50"><span className="inline-flex items-center gap-3">{busy ? "Saving…" : "Save brand look"}<ArrowIcon direction="right" /></span></button>
        <button type="button" onClick={reset} disabled={busy} className="text-sm text-white/50 underline hover:text-white disabled:opacity-50">
          Use the Studio Ruffle look
        </button>
        <span role="status" className={`text-sm ${message?.tone === "error" ? "text-red-300" : "text-white/60"}`}>
          {message?.text}
        </span>
      </div>
    </div>
  );
}

function FontPicker({
  projectId,
  slot,
  label,
  value,
  onChange,
  onPicked,
}: {
  projectId: string;
  slot: FontSlot;
  label: string;
  value: FontChoice;
  onChange: (f: FontChoice) => void;
  onPicked: (objectUrl: string) => void;
}) {
  const [family, setFamily] = useState(value.kind === "google" ? (value.family ?? "") : "");
  const [note, setNote] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setNote(null);
    const result = await checkGoogleFont(family);
    setBusy(false);
    if (result.ok) {
      setFamily(result.family);
      onChange({ kind: "google", family: result.family, googleUrl: result.googleUrl, ...(slot === "display" ? { weight: value.weight ?? 700 } : {}) });
      setNote({ tone: "ok", text: `Found ${result.family}.` });
    } else setNote({ tone: "error", text: result.error });
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setNote(null);
    try {
      const { path, token } = await createFontUpload({ projectId, slot, fileName: file.name, size: file.size });
      const { error } = await createClient().storage.from("brand-documents").uploadToSignedUrl(path, token, file);
      if (error) throw new Error(error.message);
      onPicked(URL.createObjectURL(file));
      onChange({ kind: "upload", file: path, fileName: file.name, ...(slot === "display" ? { weight: value.weight ?? 400 } : {}) });
      setNote({ tone: "ok", text: `Uploaded ${file.name}.` });
    } catch (err) {
      setNote({ tone: "error", text: err instanceof Error ? err.message : "Upload failed." });
    } finally {
      setBusy(false);
    }
  }

  const choose = (kind: FontChoice["kind"]) => {
    if (kind === "default") onChange({ kind: "default" });
    else if (value.kind !== kind) onChange({ kind, ...(slot === "display" ? { weight: kind === "google" ? 700 : 400 } : {}) } as FontChoice);
  };

  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-1 text-sm font-semibold text-white">{label}</legend>
      {(
        [
          ["default", "Studio Ruffle's font"],
          ["google", "A Google font"],
          ["upload", "Upload a font file"],
        ] as const
      ).map(([kind, text]) => (
        <label key={kind} className="flex items-center gap-2 text-sm text-white/80">
          <input type="radio" name={`${slot}-kind`} checked={value.kind === kind} onChange={() => choose(kind)} className="accent-[#ff2252]" />
          {text}
        </label>
      ))}

      {value.kind === "google" && (
        <div className="flex flex-col gap-1.5 pl-6">
          <div className="flex gap-2">
            <input
              type="text"
              value={family}
              onChange={(e) => setFamily(e.target.value)}
              placeholder="e.g. Playfair Display"
              className="min-w-0 flex-1 rounded-lg glass-field px-3 py-2 text-sm text-white placeholder:text-white/35 outline-none"
            />
            <button type="button" onClick={check} disabled={busy || !family.trim()} className="rounded-xl glass px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
              {busy ? "Checking…" : "Use font"}
            </button>
          </div>
          <a href="https://fonts.google.com" target="_blank" rel="noreferrer" className="text-xs text-white/40 underline hover:text-white/70">
            Browse Google Fonts
          </a>
        </div>
      )}

      {value.kind === "upload" && (
        <div className="flex flex-col gap-1.5 pl-6">
          <input
            type="file"
            accept=".woff2,.woff,.ttf,.otf"
            aria-label={`${label} file`}
            onChange={(e) => upload(e.target.files?.[0])}
            className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white hover:file:bg-white/15"
          />
          {value.fileName && <span className="text-xs text-white/50">Current: {value.fileName}</span>}
          <span className="text-xs text-white/40">.woff2, .woff, .ttf or .otf, up to 5MB. Only upload fonts you&apos;re licensed to use on the web.</span>
        </div>
      )}

      {slot === "display" && value.kind !== "default" && (
        <label className="flex items-center gap-2 pl-6 text-sm text-white/70">
          Weight
          <select value={value.weight ?? 700} onChange={(e) => onChange({ ...value, weight: Number(e.target.value) })} className="rounded-lg glass-field px-2 py-1 text-white">
            {WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
      )}
      {note && <span className={`pl-6 text-xs ${note.tone === "error" ? "text-red-300" : "text-white/50"}`}>{note.text}</span>}
    </fieldset>
  );
}
