"use client";

import { useState } from "react";

type Tab = "build" | "answers";

const TABS: { id: Tab; label: string }[] = [
  { id: "build", label: "Build" },
  { id: "answers", label: "Answers" },
];

// Two views of one session: build its discoveries (each with its own fixed
// delivery and phase-organized item list), and review everything that's
// come back. Both stay mounted (just `hidden`) so switching tabs never
// re-fetches or drops in-progress form state in a panel you're not looking at.
export function SessionTabs({
  build,
  answers,
  defaultTab = "build",
}: {
  build: React.ReactNode;
  answers: React.ReactNode;
  defaultTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(defaultTab);

  return (
    <div className="flex flex-col gap-8">
      <div
        className="glass-still mx-auto inline-flex w-fit gap-1.5 rounded-2xl p-1.5"
        role="tablist"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-8 py-3 text-base font-medium transition ${
              tab === t.id ? "glass-btn" : "text-white/60 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div hidden={tab !== "build"}>{build}</div>
      <div hidden={tab !== "answers"}>{answers}</div>
    </div>
  );
}
