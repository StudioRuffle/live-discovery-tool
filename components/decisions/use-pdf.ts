"use client";

import { useState } from "react";

// "Download PDF". With an address to a server-made file (the client's link), that
// is fetched and saved, so phones get the same pages as computers. Without one,
// or if it fails on a computer, the browser's own print dialog does the job.
export function usePdf(url?: string) {
  const [busy, setBusy] = useState(false);

  async function download() {
    if (!url) return window.print();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(url);
      if (!res.ok || !res.headers.get("content-type")?.includes("application/pdf")) throw new Error(String(res.status));
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "Brand strategy.pdf";
      const href = URL.createObjectURL(await res.blob());
      const link = Object.assign(document.createElement("a"), { href, download: name });
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
    } catch {
      // Printing from a phone breaks the layout, so there it is better to say so.
      if (window.matchMedia("(pointer: coarse)").matches) alert("The PDF couldn't be made just now. Please try again in a moment.");
      else window.print();
    } finally {
      setBusy(false);
    }
  }

  return { busy, label: busy ? "Preparing PDF…" : "Download PDF", download: () => void download() };
}

export type Pdf = ReturnType<typeof usePdf>;
