"use client";
import { ArrowIcon } from "@/components/discovery/arrow-icon";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addWebLink } from "../actions";

const KIND_OPTIONS = [
  { value: "other", label: "Web page" },
  { value: "audit", label: "Brand audit" },
  { value: "transcript", label: "Chat transcript" },
];

export function WebLinkForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState("other");
  const [crawl, setCrawl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) {
      setMessage({ tone: "error", text: "Paste a web address first." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await addWebLink({ projectId, url, kind, label, crawl });
      setMessage(
        result.note
          ? { tone: "error", text: `Added, but: ${result.note}` }
          : { tone: "ok", text: `Added. Read ${result.pages > 1 ? `${result.pages} pages, ` : ""}${result.wordCount.toLocaleString()} words.` }
      );
      setUrl("");
      setLabel("");
      router.refresh();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Couldn't add that link." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl glass-still p-4">
      <p className="text-sm font-semibold">Add a web link</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label="What kind of link"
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
          placeholder="Name (optional), e.g. Company website"
          className="flex-1 rounded-xl glass-field px-4 py-2.5 text-white placeholder:text-white/40 outline-none"
        />
      </div>
      <input
        type="text"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://..."
        aria-label="Web address"
        className="rounded-xl glass-field px-4 py-2.5 text-white placeholder:text-white/40 outline-none"
      />
      <label className="flex items-start gap-2 text-sm text-white/80">
        <input type="checkbox" checked={crawl} onChange={(e) => setCrawl(e.target.checked)} className="mt-1 accent-[var(--color-brand)]" />
        <span>
          Read the whole site, not just this page
          <span className="block text-xs text-white/40">
            Follows links on the same site, up to 25 pages, and joins them into one source. Takes up to about 20 seconds.
          </span>
        </span>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="group rounded-xl glass-btn px-5 py-2.5 font-medium disabled:opacity-50"
        ><span className="inline-flex items-center gap-3">{busy ? (crawl ? "Reading the site…" : "Reading the page…") : "Add link"}<ArrowIcon direction="right" /></span></button>
        <span role="status" className={`text-sm ${message?.tone === "error" ? "text-red-300" : "text-white/60"}`}>
          {message?.text}
        </span>
      </div>
      <p className="text-xs text-white/40">
        The page&rsquo;s text is read once, now, and saved. A page that loads its content with scripts, or sits behind a
        login, may come through empty. Web pages and PDFs work.
      </p>
    </form>
  );
}
