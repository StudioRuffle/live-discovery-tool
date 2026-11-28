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
  title,
  heading,
  body,
  expect,
  nameInput,
  onNameInputChange,
  onSubmit,
  joining,
  joinError,
}: {
  title: string;
  heading: string;
  body: string;
  // Short "what to expect" lines shown under the intro (time, format, privacy).
  expect?: string[];
  nameInput: string;
  onNameInputChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  joining: boolean;
  joinError: string | null;
}) {
  const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;
  // The checklist lines arrive one after another, then the form.
  const formDelay = 300 + (expect?.length ?? 0) * 70 + 60;
  return (
    <main className="relative isolate min-h-screen overflow-clip bg-ink px-4 py-12 text-white sm:px-6 sm:py-16">
      <HeroGlow />
      <div className="relative z-10 mx-auto max-w-xl">
        <Panel className="pad-panel flex flex-col gap-6">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-white/70">
              {title}
            </span>
          </div>
          {/* Bleeds edge-to-edge of the enclosing Panel's `--pad` padding. */}
          <div className="bleed-x h-px bg-white/10" />

          <div className="flex flex-col items-center gap-5 py-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset */}
            <img
              src="/brand/emoji/heart-eyes_3.png"
              alt=""
              className={`emoji-in ${expect?.length ? "h-40 w-40" : "h-56 w-56"} object-contain`}
            />
            <h1 className="fade-up font-display text-5xl leading-tight text-brand" style={delay(140)}>
              {heading}
            </h1>
            <p className="fade-up text-white/70" style={delay(220)}>
              {body}
            </p>
            {expect && expect.length > 0 && (
              <ul
                className="fade-up flex w-full flex-col gap-2.5 glass-still rounded-2xl px-5 py-4 text-left text-sm leading-snug text-white/80"
                style={delay(280)}
              >
                {expect.map((line, i) => (
                  <li key={line} className="fade-up flex gap-3" style={delay(340 + i * 70)}>
                    <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0 text-brand" fill="none" aria-hidden="true">
                      <path d="M3 8.5l3.2 3.2L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={onSubmit} className="fade-up mt-2 flex w-full flex-col gap-3" style={delay(formDelay)}>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => onNameInputChange(e.target.value)}
                placeholder="Your name"
                required
                maxLength={60}
                className="glass-field rounded-2xl px-4 py-3.5 text-lg text-white placeholder:text-white/40 outline-none"
              />
              {joinError && <p className="text-sm text-red-300">{joinError}</p>}
              <button
                type="submit"
                disabled={joining}
                className="group glass-btn flex min-w-48 items-center justify-between gap-6 self-center rounded-2xl px-6 py-4 text-base font-normal disabled:opacity-50"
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
