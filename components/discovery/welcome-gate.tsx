import { HeroGlow } from "./hero-glow";
import { Panel } from "./panel";
import { ArrowIcon } from "./arrow-icon";

// The shared entry screen ahead of both the questionnaire and the live
// Workshop - name capture gated behind the brand's heart-eyes emoji
// (always this asset for this screen, per Figma's "Welcome" frame, shared
// with the emailed link graphic). Stateless/presentational: the caller
// owns the name input value and submit handling, since each flow's join
// logic (which table it writes to, which progress key it seeds) differs.
export function WelcomeGate({
  clientName,
  discoveryName,
  heading,
  body,
  nameInput,
  onNameInputChange,
  onSubmit,
  joining,
  joinError,
}: {
  clientName: string;
  discoveryName: string;
  heading: string;
  body: string;
  nameInput: string;
  onNameInputChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  joining: boolean;
  joinError: string | null;
}) {
  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-ink px-6 py-16 text-white">
      <HeroGlow />
      <div className="relative z-10 mx-auto max-w-xl">
        <Panel className="flex flex-col gap-6 p-8">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-white/70">
              {clientName ? `${clientName} - ${discoveryName}` : discoveryName}
            </span>
          </div>
          {/* Bleeds edge-to-edge of the enclosing Panel's `p-8` padding. */}
          <div className="-mx-8 h-px bg-line" />

          <div className="flex flex-col items-center gap-5 py-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset */}
            <img
              src="/brand/emoji/heart-eyes_3.png"
              alt=""
              className="h-56 w-56 object-contain"
            />
            <h1 className="font-display text-5xl leading-tight text-brand">{heading}</h1>
            <p className="text-white/70">{body}</p>
            <form onSubmit={onSubmit} className="mt-2 flex w-full flex-col gap-3">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => onNameInputChange(e.target.value)}
                placeholder="Your name"
                autoFocus
                required
                maxLength={60}
                className="rounded-xl border border-line bg-white/[0.05] px-4 py-3.5 text-lg text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
              />
              {joinError && <p className="text-sm text-red-300">{joinError}</p>}
              <button
                type="submit"
                disabled={joining}
                className="flex items-center justify-center gap-3 self-center rounded-xl bg-brand px-7 py-3.5 text-base font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
              >
                {joining ? "Starting…" : "Start"}
                <ArrowIcon direction="right" />
              </button>
            </form>
          </div>
        </Panel>
      </div>
    </main>
  );
}
