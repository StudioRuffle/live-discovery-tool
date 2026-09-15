"use client";

import { useState } from "react";

type Tab = "questionnaire" | "workshop" | "answers";

const TABS: { id: Tab; label: string }[] = [
  { id: "questionnaire", label: "Questionnaire" },
  { id: "workshop", label: "Workshop" },
  { id: "answers", label: "Answers" },
];

// Three views of one session: set up / send the pre-session questionnaire,
// run the live in-room workshop, and review everything that's come back.
// All three stay mounted (just `hidden`) so switching tabs never re-fetches
// or drops in-progress form state in a panel you're not looking at.
export function SessionTabs({
  questionnaire,
  workshop,
  answers,
  defaultTab = "questionnaire",
}: {
  questionnaire: React.ReactNode;
  workshop: React.ReactNode;
  answers: React.ReactNode;
  defaultTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(defaultTab);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex gap-1 border-b border-ink/15" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              tab === t.id
                ? "border-brand text-ink"
                : "border-transparent text-ink/45 hover:text-ink/70"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div hidden={tab !== "questionnaire"}>{questionnaire}</div>
      <div hidden={tab !== "workshop"}>{workshop}</div>
      <div hidden={tab !== "answers"}>{answers}</div>
    </div>
  );
}
