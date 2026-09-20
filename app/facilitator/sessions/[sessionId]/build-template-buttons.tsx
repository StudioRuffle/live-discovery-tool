"use client";

import { useState } from "react";
import { buildLiveDiscoveryTemplate, buildPreDiscoveryTemplate } from "./template-actions";

const buttonClass =
  "self-start rounded-xl border border-brand/50 px-4 py-2 text-sm font-semibold text-brand transition hover:border-brand disabled:opacity-50";

// Scaffolds a whole discovery in one click from the fixed content in
// lib/discovery-templates.ts, so Chris can walk through and edit each
// item's real content afterward instead of building 25+ items by hand
// every time. Each click always creates a fresh discovery, same as
// clicking "+ Add discovery" twice - no special guard needed.
export function BuildTemplateButtons({ sessionId }: { sessionId: string }) {
  const [building, setBuilding] = useState<"pre" | "live" | null>(null);

  async function handleBuild(kind: "pre" | "live") {
    setBuilding(kind);
    const formData = new FormData();
    formData.set("session_id", sessionId);
    try {
      await (kind === "pre" ? buildPreDiscoveryTemplate : buildLiveDiscoveryTemplate)(formData);
    } finally {
      setBuilding(null);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => handleBuild("pre")}
        disabled={building !== null}
        className={buttonClass}
      >
        {building === "pre" ? "Building…" : "Build Pre-Discovery"}
      </button>
      <button
        type="button"
        onClick={() => handleBuild("live")}
        disabled={building !== null}
        className={buttonClass}
      >
        {building === "live" ? "Building…" : "Build Live Discovery"}
      </button>
    </>
  );
}
