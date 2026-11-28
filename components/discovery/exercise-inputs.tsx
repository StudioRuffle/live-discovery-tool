import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { focusOnDesktop } from "./focus-on-desktop";
import { createPortal } from "react-dom";
import { OptionLabel } from "./option-label";
import { CollapsePair } from "./collapse-pair";
import { FooterButton } from "./footer-slot";
import { Reveal } from "./reveal";
import { AudioRecorder, type AudioClip } from "./audio-recorder";
import { ImageLightbox } from "@/components/image-lightbox";
import { ReactionIcon } from "@/components/reaction-icon";
import type {
  AllocationItem,
  Competitor,
  GallerySortBucket,
  ImageItem,
  Pair,
  PerceptualMapConfig,
  RatingTrait,
  Swatch,
} from "@/lib/types";
import { CheckIcon, CrossIcon } from "./check-icon";

// Pure presentational pieces for each live exercise type - pulled out of
// the old attendee-flow.tsx so workshop-flow.tsx's per-step render stays
// readable. No data-fetching or progress logic lives here; each takes its
// slice of state and callbacks from the parent, same division of labour as
// questionnaire-flow.tsx's QuestionBody.

const inputClass =
  "w-full glass-field rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none";

function SubmitError({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return null;
  return (
    <p className="text-sm text-red-300">
      {error}{" "}
      <button onClick={onRetry} className="underline">
        Retry
      </button>
    </p>
  );
}

export function PairChoiceInput({
  pair,
  position,
  total,
  progressLabel,
  instruction,
  selectedSide,
  onSelectSide,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  pair: Pair;
  position: number;
  total: number;
  progressLabel: string;
  instruction: string;
  selectedSide: "left" | "right" | null;
  onSelectSide: (side: "left" | "right") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  // Each new pair slides in from the right (skipped on first show and for
  // anyone who prefers reduced motion).
  const wrapperRef = useRef<HTMLDivElement>(null);
  const lastPairId = useRef<string | null>(null);
  useLayoutEffect(() => {
    const previous = lastPairId.current;
    lastPairId.current = pair.id;
    if (previous === null || previous === pair.id) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    wrapperRef.current?.animate(
      [
        { opacity: 0, transform: "translateX(28px)" },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }, [pair.id]);

  function choose(side: "left" | "right") {
    // A tiny tick on phones that support it.
    if (selectedSide !== side) navigator.vibrate?.(12);
    onSelectSide(side);
  }

  return (
    <div ref={wrapperRef} className="flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col items-center gap-3">
        <p className="text-center text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-white/55">
          {progressLabel} {position} of {total}
        </p>
        {total <= 12 && (
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: total }).map((_, i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                  i + 1 < position
                    ? "w-2 bg-brand"
                    : i + 1 === position
                      ? "w-5 bg-brand"
                      : "w-2 bg-white/20"
                }`}
              />
            ))}
          </div>
        )}
      </div>
      <p className="text-center text-base leading-snug text-white/75">{instruction}</p>
      <CollapsePair
        ariaLabel={instruction}
        options={[
          { key: "left", label: pair.left },
          { key: "right", label: pair.right },
        ]}
        selectedKey={selectedSide}
        onSelect={(k) => choose(k as "left" | "right")}
      />
      {selectedSide && (
        <Reveal gap={16}>
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            aria-label="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <FooterButton onClick={onSubmit} disabled={submitting}>{submitting ? "Saving…" : "Continue"}</FooterButton>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
        </Reveal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Word pairs: every pair on one screen. Each is the same fine slider as the
// points question; the thumb rests hollow in the middle, and sliding it (or
// tapping a word) sends it to that end, where it fills in coral and the word
// turns coral too. Each pair is still saved as its own left/right answer.
// ---------------------------------------------------------------------------
function PairSlider({
  pair,
  side,
  onChange,
}: {
  pair: Pair;
  side: "left" | "right" | null;
  onChange: (side: "left" | "right") => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const raf = useRef(0);
  const dragging = useRef(false);
  const mounted = useRef(false);
  const settled = useRef(side === null ? 50 : side === "left" ? 0 : 100);

  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Put the thumb at v (0 to 100) and colour the track from the middle out to it.
  function paint(v: number) {
    const el = ref.current;
    if (!el) return;
    el.value = String(v);
    el.style.setProperty("--lo", String(Math.min(50, v) / 100));
    el.style.setProperty("--hi", String(Math.max(50, v) / 100));
  }
  function glideTo(target: number) {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(raf.current);
    const from = Number(el.value);
    if (from === target || reduce()) {
      paint(target);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 420);
      paint(from + (target - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }
  function pulse() {
    const el = ref.current;
    if (!el || reduce()) return;
    el.classList.remove("dial-pulse");
    void el.offsetWidth;
    el.classList.add("dial-pulse");
  }
  function choose(next: "left" | "right") {
    if (next !== side) navigator.vibrate?.(10);
    onChange(next);
  }

  // Follow the chosen side (a tap on a word, the keyboard, or a finished slide).
  useLayoutEffect(() => {
    if (dragging.current) return;
    const target = side === null ? 50 : side === "left" ? 0 : 100;
    settled.current = target;
    if (!mounted.current) {
      mounted.current = true;
      paint(target);
      return;
    }
    glideTo(target);
    if (side !== null) pulse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function release() {
    if (!dragging.current) return;
    dragging.current = false;
    const v = Number(ref.current?.value ?? 50);
    // Let go close to the middle and it returns to where it was.
    const target = Math.abs(v - 50) < 8 ? settled.current : v < 50 ? 0 : 100;
    settled.current = target;
    glideTo(target);
    if (target !== 50) {
      onChange(target === 0 ? "left" : "right");
      pulse();
    }
  }

  return (
    <div className="flex flex-col gap-1 py-4">
      <div className="flex items-start justify-between gap-3">
        {(["left", "right"] as const).map((s) => (
          <button
            key={s}
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => choose(s)}
            className={`min-w-0 max-w-[58%] break-words text-[1.2rem] font-light leading-tight tracking-tight transition-colors duration-300 motion-reduce:transition-none ${
              s === "right" ? "text-right" : "text-left"
            } ${side === null ? "text-white/85" : side === s ? "text-brand" : "text-white/35"}`}
          >
            {pair[s]}
          </button>
        ))}
      </div>
      <input
        ref={ref}
        type="range"
        min={0}
        max={100}
        step={1}
        defaultValue={50}
        aria-label={`${pair.left} or ${pair.right}`}
        aria-valuetext={side === null ? "Not answered yet" : pair[side]}
        className={`dial-range dial-fine dial-center ${side === null ? "dial-range--empty" : ""}`}
        onPointerDown={() => {
          dragging.current = true;
          cancelAnimationFrame(raf.current);
        }}
        onChange={(e) => {
          if (!dragging.current) return;
          const v = Number(e.currentTarget.value);
          e.currentTarget.style.setProperty("--lo", String(Math.min(50, v) / 100));
          e.currentTarget.style.setProperty("--hi", String(Math.max(50, v) / 100));
          // The word lights up as soon as it's clearly past the middle.
          if (Math.abs(v - 50) >= 8) {
            const next = v < 50 ? "left" : "right";
            if (next !== side) choose(next);
          }
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onBlur={release}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "Home") {
            e.preventDefault();
            choose("left");
          } else if (e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "End") {
            e.preventDefault();
            choose("right");
          }
        }}
      />
    </div>
  );
}

export function WordPairsInput({
  pairs,
  answers,
  onAnswer,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
  hint,
}: {
  pairs: Pair[];
  answers: Record<string, "left" | "right">;
  onAnswer: (pairId: string, side: "left" | "right") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  hint?: string;
}) {
  const remaining = pairs.filter((p) => !answers[p.id]).length;
  return (
    <div className="flex w-full max-w-md flex-col gap-6">
      <p className="text-center text-base leading-snug text-white/75">{hint ?? "Slide towards the word that fits best."}</p>
      <div className="glass-still divide-y divide-white/8 rounded-2xl px-4">
        {pairs.map((p) => (
          <PairSlider key={p.id} pair={p} side={answers[p.id] ?? null} onChange={(side) => onAnswer(p.id, side)} />
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        placeholder="Add a short note (optional)"
        aria-label="Add a short note (optional)"
        maxLength={280}
        rows={2}
        className={inputClass}
      />
      <FooterButton onClick={onSubmit} disabled={submitting || remaining !== 0} idle={remaining !== 0}>
        {submitting ? "Saving…" : remaining !== 0 ? `${remaining} to go` : "Continue"}
      </FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function KeepCutInputs({
  keepText,
  cutText,
  onKeepChange,
  onCutChange,
  onSubmit,
  submitting,
  submitError,
}: {
  keepText: string;
  cutText: string;
  onKeepChange: (v: string) => void;
  onCutChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div>
        <label className="mb-1 block text-sm font-semibold text-white/70">
          One thing you couldn&apos;t lose
        </label>
        <textarea
          value={keepText}
          onChange={(e) => onKeepChange(e.target.value)}
          maxLength={200}
          rows={2}
          className={inputClass}
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-semibold text-white/70">
          One thing that needs to go
        </label>
        <textarea
          value={cutText}
          onChange={(e) => onCutChange(e.target.value)}
          maxLength={200}
          rows={2}
          className={inputClass}
        />
      </div>
      <FooterButton onClick={onSubmit} disabled={submitting || !keepText.trim() || !cutText.trim()}>
        {submitting ? "Saving…" : "Continue"}
      </FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

// An image that fades in once it has loaded (instead of popping in half
// drawn). Remounted per src by its `key`, so each new image fades afresh.
function FadeImage({ src, className }: { src: string; className: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- attendee-supplied Storage URL, not a static asset
    <img
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0) setLoaded(true);
      }}
      src={src}
      alt=""
      draggable={false}
      onLoad={() => setLoaded(true)}
      className={`${className} transition-opacity duration-500 motion-reduce:transition-none ${
        loaded ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}

// The two reaction buttons (visual reaction and journey stages): a clean outline
// thumb each, no words (the question above says what they mean, and the label is
// kept for screen readers). The chosen one fills in coral like the other choices.
function ReactionButtons({
  reaction,
  onReaction,
  upLabel,
  downLabel,
}: {
  reaction: "up" | "down" | null;
  onReaction: (r: "up" | "down") => void;
  upLabel: string;
  downLabel: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {(["up", "down"] as const).map((dir) => {
        const selected = reaction === dir;
        return (
          <button
            key={dir}
            type="button"
            onClick={() => {
              if (!selected) navigator.vibrate?.(10);
              onReaction(dir);
            }}
            aria-pressed={selected}
            aria-label={dir === "up" ? upLabel : downLabel}
            className={`grid h-14 place-items-center rounded-2xl border transition motion-safe:active:scale-[0.97] ${
              selected ? "select-pop glass-on" : "glass text-white/90"
            }`}
          >
            <ReactionIcon direction={dir} filled={selected} className="h-6 w-6" />
          </button>
        );
      })}
    </div>
  );
}

export function VisualReactionInput({
  imageUrl,
  mediaType,
  label,
  position,
  total,
  nextImageUrl,
  upLabel = "Right for us",
  downLabel = "Not for us",
  instruction = "Would this work for us?",
  reaction,
  onReaction,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  imageUrl: string;
  mediaType?: "image" | "video";
  label?: string;
  position: number;
  total: number;
  // The next image, fetched in the background so it's ready when we get there.
  nextImageUrl?: string;
  upLabel?: string;
  downLabel?: string;
  instruction?: string;
  reaction: "up" | "down" | null;
  onReaction: (r: "up" | "down") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  useEffect(() => {
    if (!nextImageUrl) return;
    const preload = new Image();
    preload.src = nextImageUrl;
  }, [nextImageUrl]);

  // Each new image slides in from the right (skipped on first show and for
  // anyone who prefers reduced motion).
  const wrapperRef = useRef<HTMLDivElement>(null);
  const lastUrl = useRef<string | null>(null);
  useLayoutEffect(() => {
    const previous = lastUrl.current;
    lastUrl.current = imageUrl;
    if (previous === null || previous === imageUrl) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    wrapperRef.current?.animate(
      [
        { opacity: 0, transform: "translateX(28px)" },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }, [imageUrl]);

  // A video board can be taken full screen, so a busy bento can be read properly on a phone.
  const videoRef = useRef<HTMLVideoElement>(null);
  function goFullscreen() {
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!v) return;
    if (v.requestFullscreen) void v.requestFullscreen().catch(() => {});
    else v.webkitEnterFullscreen?.();
  }

  // The "1 / 6" tag, on the image's top-left corner.
  const tag = (
    <span className="absolute left-3 top-3 rounded-lg bg-black/55 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
      {position} / {total}
    </span>
  );

  return (
    <div ref={wrapperRef} className={`flex w-full flex-col gap-4 ${mediaType === "video" ? "max-w-2xl" : "max-w-md"}`}>
      {mediaType === "video" ? (
        <>
          <div className="relative overflow-hidden rounded-[18px] border border-white/20 bg-black">
            <video
              ref={videoRef}
              key={imageUrl}
              src={imageUrl}
              autoPlay
              muted
              loop
              playsInline
              controls
              preload="auto"
              className="aspect-video w-full object-contain"
            />
            {total > 1 && tag}
            <button
              type="button"
              onClick={goFullscreen}
              aria-label="Watch full screen"
              className="absolute right-3 top-3 flex items-center gap-2 rounded-xl border border-white/25 bg-black/60 px-3 py-1.5 text-xs font-medium text-white"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
              Full screen
            </button>
          </div>
          {label && <p className="text-center text-sm leading-snug text-white/65">{label}</p>}
        </>
      ) : (
        // The whole image, never cropped, in a hairline frame. The "1 / 6" tag and a
        // plus badge (so it's clear a tap opens it full screen) sit on the image; the
        // caption, which says what to look at, gets its own larger bar underneath so it
        // never covers the picture.
        <ImageLightbox
          key={imageUrl}
          src={imageUrl}
          caption={label}
          className="w-full rounded-[18px] border border-white/20 bg-black/25"
          thumbnail={
            <span className="flex flex-col">
              <span className="relative flex items-center justify-center">
                <FadeImage src={imageUrl} className="max-h-[42vh] w-auto max-w-full object-contain" />
                {tag}
                <span
                  aria-hidden="true"
                  className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-xl border border-white/25 bg-black/55 text-white"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </span>
              {label && (
                <span className="block border-t border-white/15 bg-white/[0.07] px-4 py-3.5 text-left text-[1.1rem] font-medium leading-snug text-white [text-wrap:pretty]">
                  {label}
                </span>
              )}
            </span>
          }
        />
      )}
      <p className="text-center text-[1.05rem] leading-snug text-white/90">{instruction}</p>
      <p role="status" aria-live="polite" className="sr-only">
        {reaction ? `Selected: ${reaction === "up" ? upLabel : downLabel}` : ""}
      </p>
      <ReactionButtons reaction={reaction} onReaction={onReaction} upLabel={upLabel} downLabel={downLabel} />
      {reaction && (
        <Reveal gap={12}>
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Why? (optional)"
            aria-label="Why? (optional)"
            maxLength={280}
            rows={2}
            className="w-full glass-field rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none"
          />
        </Reveal>
      )}
      <SubmitError error={submitError} onRetry={onSubmit} />
      <FooterButton onClick={onSubmit} disabled={submitting || !reaction} idle={!reaction}>
        {submitting ? "Saving…" : "Continue"}
      </FooterButton>
    </div>
  );
}

// The same colours the facilitator's map panel uses, so a dot on someone's
// phone matches the dot on the room screen.
const MAP_COLORS = ["#FF2252", "#38bdf8", "#a3e635", "#facc15", "#a78bfa", "#2dd4bf", "#f97316", "#fb7185"];

// Place each competitor on a two-axis map. Names sit in a tray under the map
// and are dragged onto it (or tapped, then the map tapped); dots already on
// the map can be dragged to adjust them, or the name dragged again.
export function PerceptualMapGrid({
  config,
  placements,
  activeCompetitorId,
  onGridClick,
  onPlace,
  onSelectCompetitor,
  onSubmit,
  submitting,
  submitError,
  hint,
}: {
  config: PerceptualMapConfig;
  placements: Record<string, { x: number; y: number }>;
  activeCompetitorId: string | null;
  onGridClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onPlace: (id: string, x: number, y: number) => void;
  onSelectCompetitor: (id: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  hint?: string;
}) {
  const placedCount = config.competitors.filter((c) => placements[c.id]).length;
  const allPlaced = placedCount === config.competitors.length;
  const activeName = config.competitors.find((c) => c.id === activeCompetitorId)?.name;
  const gridRef = useRef<HTMLDivElement>(null);
  const colorOf = (id: string) => MAP_COLORS[Math.max(0, config.competitors.findIndex((c) => c.id === id)) % MAP_COLORS.length];

  // A name being dragged from the tray: a ghost follows the finger.
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number } | null>(null);
  const drag = useRef<{ id: string; startX: number; startY: number; moved: boolean } | null>(null);

  function toMap(clientX: number, clientY: number) {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height)),
      inside: clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom,
    };
  }

  function chipDown(e: React.PointerEvent, id: string) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, startX: e.clientX, startY: e.clientY, moved: false };
  }
  function chipMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6) d.moved = true;
    if (d.moved) setGhost({ id: d.id, x: e.clientX, y: e.clientY });
  }
  function chipUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    setGhost(null);
    if (!d) return;
    if (!d.moved) {
      onSelectCompetitor(d.id); // a tap: pick it, then tap the map
      return;
    }
    const at = toMap(e.clientX, e.clientY);
    if (at?.inside) onPlace(d.id, at.x, at.y);
  }

  // A dot already on the map: drag it to move it.
  const dotDrag = useRef<string | null>(null);
  function dotDown(e: React.PointerEvent, id: string) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dotDrag.current = id;
  }
  function dotMove(e: React.PointerEvent) {
    if (!dotDrag.current) return;
    const at = toMap(e.clientX, e.clientY);
    if (at) onPlace(dotDrag.current, at.x, at.y);
  }
  function dotUp() {
    dotDrag.current = null;
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-3">
      <p className="text-center text-base font-medium text-white/85">
        {hint ?? "Drag each name onto the map to show where it sits today."}
      </p>
      <div className="text-center text-sm font-semibold text-white/60">{config.yAxis.top}</div>
      <div className="flex items-stretch gap-1.5">
        <div className="flex items-center rotate-180 text-xs font-semibold text-white/60 [writing-mode:vertical-rl]">
          {config.xAxis.left}
        </div>
        <div
          ref={gridRef}
          onClick={onGridClick}
          className="relative aspect-square flex-1 rounded-2xl border border-white/20 bg-white/[0.04]"
        >
          {/* centre lines, so the four corners read as four different positions */}
          <div className="pointer-events-none absolute left-1/2 top-0 h-full w-px bg-white/10" />
          <div className="pointer-events-none absolute left-0 top-1/2 h-px w-full bg-white/10" />
          {placedCount === 0 && (
            <p className="pointer-events-none absolute inset-0 grid place-items-center px-8 text-center text-sm text-white/35">
              Drop names here
            </p>
          )}
          {config.competitors.map((c) => {
            const p = placements[c.id];
            if (!p) return null;
            return (
              <div
                key={c.id}
                onPointerDown={(e) => dotDown(e, c.id)}
                onPointerMove={dotMove}
                onPointerUp={dotUp}
                onPointerCancel={dotUp}
                onClick={(e) => e.stopPropagation()}
                className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab flex-col items-center justify-center"
                style={{ left: `${p.x * 100}%`, top: `${(1 - p.y) * 100}%`, touchAction: "none" }}
              >
                <span className="h-5 w-5 rounded-full border-2 border-white shadow" style={{ background: colorOf(c.id) }} />
                <span className="pointer-events-none absolute top-full -mt-1 whitespace-nowrap rounded bg-black/55 px-1.5 text-[11px] font-semibold text-white">
                  {c.name}
                </span>
              </div>
            );
          })}
        </div>
        <div className="flex items-center text-xs font-semibold text-white/60 [writing-mode:vertical-rl]">
          {config.xAxis.right}
        </div>
      </div>
      <div className="text-center text-sm font-semibold text-white/60">{config.yAxis.bottom}</div>

      <div className="mt-1 flex flex-wrap justify-center gap-2">
        {config.competitors.map((c) => {
          const placed = !!placements[c.id];
          return (
            <button
              key={c.id}
              type="button"
              onPointerDown={(e) => chipDown(e, c.id)}
              onPointerMove={chipMove}
              onPointerUp={chipUp}
              onPointerCancel={() => {
                drag.current = null;
                setGhost(null);
              }}
              style={{ touchAction: "none" }}
              className={`flex cursor-grab select-none items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                activeCompetitorId === c.id
                  ? "select-pop glass-on-soft text-white"
                  : placed
                    ? "border-white/25 text-white/60"
                    : "glass text-white"
              } ${ghost?.id === c.id ? "opacity-40" : ""}`}
            >
              <span className="h-3 w-3 rounded-full" style={{ background: colorOf(c.id) }} />
              {placed ? <CheckIcon /> : null}
              {c.name}
            </button>
          );
        })}
      </div>

      <p className="text-center text-sm text-white/60">
        {activeCompetitorId
          ? `Now tap the map to place ${activeName}.`
          : allPlaced
            ? "All placed. Drag any dot to adjust it, or continue."
            : `${placedCount} of ${config.competitors.length} placed. Or tap a name, then tap the map.`}
      </p>

      <FooterButton onClick={onSubmit} disabled={submitting || !allPlaced}>{submitting ? "Saving…" : "Continue"}</FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />

      {ghost &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[200] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl border border-white/60 bg-black/80 px-3.5 py-2 text-sm font-semibold text-white shadow-lg"
            style={{ left: ghost.x, top: ghost.y }}
          >
            <span className="h-3 w-3 rounded-full" style={{ background: colorOf(ghost.id) }} />
            {config.competitors.find((c) => c.id === ghost.id)?.name}
          </div>,
          document.body
        )}
    </div>
  );
}

// Tap to rank: nothing is ranked at the start. Tap the one that matters most and
// it becomes 1, then the next for 2, and so on. Tap a ranked one to take it back
// off (the ones after it move up). No dragging, so nothing fights with scrolling
// on a phone, and the order can't be submitted by accident. The list is shown in
// a shuffled order so the position on screen doesn't nudge the answer.
export function PriorityRankingList({
  order,
  labelById,
  picks,
  onToggle,
  onReset,
  onSubmit,
  submitting,
  submitError,
  hint,
}: {
  order: string[]; // display order
  labelById: Map<string, string>;
  picks: string[]; // ids in the order they were ranked
  onToggle: (id: string) => void;
  onReset: () => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  hint?: string;
}) {
  const remaining = order.length - picks.length;
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-white/65">
          {remaining === 0 ? "All ranked." : (hint ?? "Tap them in order, most important first.")}
        </p>
        {picks.length > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="shrink-0 text-xs font-semibold text-brand hover:underline"
          >
            Start again
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2.5">
        {order.map((id) => {
          const rank = picks.indexOf(id) + 1;
          const picked = rank > 0;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => {
                  navigator.vibrate?.(10);
                  onToggle(id);
                }}
                aria-pressed={picked}
                aria-label={`${labelById.get(id) ?? ""}${picked ? `, ranked ${rank}` : ""}`}
                className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition motion-safe:active:scale-[0.98] ${
                  picked ? "select-pop glass-on-soft" : "glass"
                }`}
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-sm font-semibold tabular-nums transition-colors duration-200 ${
                    picked ? "border-brand bg-brand text-ink" : "border-white/35 text-transparent"
                  }`}
                >
                  {picked ? rank : "0"}
                </span>
                <span className="min-w-0 flex-1">
                  <OptionLabel label={labelById.get(id) ?? ""} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <FooterButton onClick={onSubmit} disabled={submitting || remaining !== 0} idle={remaining !== 0}>
        {submitting ? "Saving…" : remaining !== 0 ? `${remaining} to go` : "Continue"}
      </FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

// Splits a fixed budget of points across the items with sliders. A stacked
// bar at the top fills as points are spent, so the split is visible at a
// glance, and no slider can be pushed past the points still available.
export function PointAllocationInput({
  items,
  totalPoints,
  allocations,
  onChange,
  onSubmit,
  submitting,
  submitError,
}: {
  items: AllocationItem[];
  totalPoints: number;
  allocations: Record<string, number>;
  onChange: (itemId: string, points: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const used = items.reduce((sum, item) => sum + (allocations[item.id] ?? 0), 0);
  const remaining = totalPoints - used;
  const step = totalPoints % 5 === 0 ? 5 : 1;
  // The counter only gets a frosted backing once it is pinned over the rows;
  // at rest it sits flat on the panel with no visible box.
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // Segment shades for the stacked bar - all brand, stepping down in opacity.
  const shade = (index: number) => 1 - (index / Math.max(1, items.length)) * 0.6;

  function setPoints(itemId: string, value: number) {
    const current = allocations[itemId] ?? 0;
    // Can't take more than what's left on top of what this item already holds.
    onChange(itemId, Math.max(0, Math.min(value, current + remaining)));
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {/* Pinned while the rows scroll beneath it, so the points left are
          always in view. Quiet on purpose: a hairline, small caps, a thin bar. */}
      <div ref={sentinelRef} aria-hidden="true" className="-mb-4 h-px" />
      <div
        className={`sticky top-0 z-20 -mx-2 flex flex-col gap-3 px-2 pb-7 pt-3 transition-colors duration-200 [mask-image:linear-gradient(to_bottom,#000_72%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,#000_72%,transparent)] ${
          stuck ? "bg-[#3d0618]/85 backdrop-blur-xl" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-white/45">
            {remaining === 0 ? "All points spent" : "Points spent"}
          </span>
          <span
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors duration-200 ${
              remaining === 0 ? "border-brand/60 bg-brand/10 text-brand" : "border-white/12 text-white"
            }`}
          >
            {used}
            <span className="font-normal text-white/40"> / {totalPoints}</span>
          </span>
        </div>
        <div className="flex h-[3px] w-full overflow-hidden rounded-full bg-white/12">
          {items.map((item, index) => (
            <div
              key={item.id}
              className="h-full bg-brand transition-[width] duration-200 ease-out motion-reduce:transition-none"
              style={{
                width: `${((allocations[item.id] ?? 0) / totalPoints) * 100}%`,
                opacity: shade(index),
              }}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        {items.map((item) => {
          const value = allocations[item.id] ?? 0;
          return (
            <div key={item.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 pb-2.5 pt-4">
              <div className="flex items-start justify-between gap-4">
                <span className="min-w-0 flex-1 text-left">
                  <OptionLabel
                    label={item.label}
                    titleClassName="text-[0.95rem] font-medium leading-snug text-white"
                    detailClassName="mt-1 text-[0.8rem] font-normal leading-snug text-white/60"
                  />
                </span>
                <span
                  className={`mt-px min-w-9 shrink-0 rounded-lg border px-2 py-1 text-center text-xs font-semibold tabular-nums transition-colors duration-200 ${
                    value > 0 ? "border-brand/50 bg-brand/10 text-brand" : "border-white/10 text-white/35"
                  }`}
                >
                  {value}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={totalPoints}
                step={step}
                value={value}
                onChange={(e) => setPoints(item.id, Number(e.target.value))}
                aria-label={`Points for ${item.label}`}
                style={{ "--pct": `${(value / totalPoints) * 100}%` } as React.CSSProperties}
                className={`dial-range dial-fine mt-2 ${value === 0 ? "dial-range--empty" : ""}`}
              />
            </div>
          );
        })}
      </div>
      <FooterButton onClick={onSubmit} disabled={submitting || remaining !== 0} idle={remaining !== 0}>
        {submitting ? "Saving…" : remaining !== 0 ? `${remaining} to go` : "Continue"}
      </FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

// One reference: a link, a photo, or a spoken note - whichever's easiest -
// with the "why" reasoning appearing underneath only once one of those is
// given, as a bonus, never required to progress. Nothing here is required
// except by the parent's "give us at least one" rule.
function ReferenceSlot({
  why,
  link,
  file,
  audioClip,
  onWhyChange,
  onLinkChange,
  onFileChange,
  onAudioClip,
  onAudioRemove,
  autoFocus,
}: {
  why: string;
  link: string;
  file: File | null;
  audioClip: AudioClip | null;
  onWhyChange: (value: string) => void;
  onLinkChange: (value: string) => void;
  onFileChange: (file: File | null) => void;
  onAudioClip: (clip: AudioClip) => void;
  onAudioRemove: () => void;
  autoFocus: boolean;
}) {
  // The two extras start tucked away behind quiet links, so the first thing
  // anyone sees is just a name box and a line on why.
  const [imageOpen, setImageOpen] = useState(() => Boolean(file));
  const [voiceOpen, setVoiceOpen] = useState(() => Boolean(audioClip));

  return (
    <div className="glass-still flex flex-col gap-3 rounded-3xl p-5">
      <input
        type="text"
        autoCapitalize="sentences"
        autoCorrect="off"
        spellCheck={false}
        value={link}
        onChange={(e) => onLinkChange(e.target.value)}
        placeholder="A name or a link"
        aria-label="Event or brand: a name or a link"
        ref={autoFocus ? focusOnDesktop : undefined}
        className={inputClass}
      />
      <input
        type="text"
        value={why}
        onChange={(e) => onWhyChange(e.target.value)}
        placeholder="What would you borrow?"
        aria-label="What would you borrow? (optional)"
        maxLength={200}
        className={inputClass}
      />
      {(!imageOpen || !voiceOpen) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {!imageOpen && (
            <button
              type="button"
              onClick={() => setImageOpen(true)}
              className="text-xs font-semibold text-brand hover:underline"
            >
              + Add a photo
            </button>
          )}
          {!voiceOpen && (
            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              className="text-xs font-semibold text-brand hover:underline"
            >
              + Add a voice note
            </button>
          )}
        </div>
      )}
      {imageOpen && (
        <Reveal gap={12}>
          <div className="flex flex-col gap-2">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
              aria-label="Reference photo"
              className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-3 file:py-1.5 file:text-white"
            />
            {file && (
              // eslint-disable-next-line @next/next/no-img-element -- local file preview, not a static asset
              <img src={URL.createObjectURL(file)} alt="" className="aspect-square w-full rounded-xl object-cover" />
            )}
          </div>
        </Reveal>
      )}
      {voiceOpen && (
        <Reveal gap={12}>
          <AudioRecorder clip={audioClip} saved={null} onClip={onAudioClip} onRemove={onAudioRemove} />
        </Reveal>
      )}
    </div>
  );
}

export function AttendeeReferencesInput({
  maxReferences,
  files,
  links,
  whys,
  audioClips,
  onFileChange,
  onLinkChange,
  onWhyChange,
  onAudioClip,
  onAudioRemove,
  onSubmit,
  submitting,
  submitError,
}: {
  maxReferences: number;
  files: (File | null)[];
  links: string[];
  whys: string[];
  audioClips: (AudioClip | null)[];
  onFileChange: (index: number, file: File | null) => void;
  onLinkChange: (index: number, value: string) => void;
  onWhyChange: (index: number, value: string) => void;
  onAudioClip: (index: number, clip: AudioClip) => void;
  onAudioRemove: (index: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const given = (i: number) => Boolean(whys[i]?.trim() || audioClips[i] || links[i]?.trim() || files[i]);
  const anyGiven = Array.from({ length: maxReferences }).some((_, i) => given(i));

  // How many slots are showing: at least one, plus every slot already
  // filled from a previous visit to this screen (e.g. tapping Back and
  // forward again) - "+ Add another" only reveals the next one once the
  // last open slot has something in it, so a first-time visitor only ever
  // sees a single question at a time.
  const [openCount, setOpenCount] = useState(() =>
    Math.max(1, Array.from({ length: maxReferences }).filter((_, i) => given(i)).length)
  );
  // Slots present when this screen first appeared don't grow in (the step
  // itself already animates in) - only ones added afterwards, by tapping
  // "+ Add another", get their own reveal.
  const [initialOpenCount] = useState(openCount);
  const canAddAnother = openCount < maxReferences && given(openCount - 1);

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {Array.from({ length: openCount }).map((_, i) => {
        const slot = (
          <ReferenceSlot
            why={whys[i] ?? ""}
            link={links[i] ?? ""}
            file={files[i] ?? null}
            audioClip={audioClips[i] ?? null}
            onWhyChange={(v) => onWhyChange(i, v)}
            onLinkChange={(v) => onLinkChange(i, v)}
            onFileChange={(f) => onFileChange(i, f)}
            onAudioClip={(clip) => onAudioClip(i, clip)}
            onAudioRemove={() => onAudioRemove(i)}
            autoFocus={i === 0}
          />
        );
        // Already-open slots render plainly; only a freshly added one grows in.
        return i < initialOpenCount ? (
          <div key={i}>{slot}</div>
        ) : (
          <Reveal key={i} gap={16}>
            {slot}
          </Reveal>
        );
      })}
      {canAddAnother && (
        <Reveal>
          <button
            type="button"
            onClick={() => setOpenCount((n) => Math.min(maxReferences, n + 1))}
            className="glass self-center rounded-xl px-6 py-3 text-sm font-semibold text-white/85 hover:text-white"
          >
            + Add another
          </button>
        </Reveal>
      )}
      <FooterButton onClick={onSubmit} disabled={submitting || !anyGiven}>{submitting ? "Saving…" : "Continue"}</FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function GallerySortInput({
  image,
  buckets,
  selectedBucketId,
  onSelectBucket,
  onSubmit,
  submitting,
  submitError,
}: {
  image: ImageItem;
  buckets: GallerySortBucket[];
  selectedBucketId: string | null;
  onSelectBucket: (id: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- attendee-facing Storage URL, not a static asset */}
      <img src={image.url} alt="" className="aspect-square w-full rounded-2xl object-cover" />
      {image.label && <p className="text-center text-white/70">{image.label}</p>}
      <div className="grid grid-cols-1 gap-3">
        {buckets.map((bucket) => (
          <button
            key={bucket.id}
            onClick={() => onSelectBucket(bucket.id)}
            className={`rounded-2xl border px-6 py-4 text-xl font-bold transition ${
              selectedBucketId === bucket.id ? "select-pop glass-on" : "glass"
            }`}
          >
            {bucket.label}
          </button>
        ))}
      </div>
      {selectedBucketId && (
        <Reveal gap={16}>
        <div className="flex flex-col gap-4">
          <FooterButton onClick={onSubmit} disabled={submitting}>{submitting ? "Saving…" : "Continue"}</FooterButton>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
        </Reveal>
      )}
    </div>
  );
}

export function GalleryChoiceInput({
  images,
  prompt,
  selectedImageId,
  onSelectImage,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  images: ImageItem[];
  prompt?: string;
  selectedImageId: string | null;
  onSelectImage: (id: string) => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {prompt && (
        <p className="text-center text-lg text-white/70">
          Which one feels most <span className="font-bold text-brand">&ldquo;{prompt}&rdquo;</span>?
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {images.map((img) => (
          <button
            key={img.id}
            onClick={() => onSelectImage(img.id)}
            className={`overflow-hidden rounded-3xl border transition motion-safe:active:scale-[0.97] ${
              selectedImageId === img.id ? "border-brand shadow-[0_0_0_3px_rgb(255_34_82/0.35)]" : "border-white/15"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- attendee-facing Storage URL, not a static asset */}
            <img src={img.url} alt="" className="aspect-square w-full object-cover" />
          </button>
        ))}
      </div>
      {selectedImageId && (
        <Reveal gap={16}>
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            aria-label="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <FooterButton onClick={onSubmit} disabled={submitting}>{submitting ? "Saving…" : "Continue"}</FooterButton>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
        </Reveal>
      )}
    </div>
  );
}

export function ColourReactionInput({
  swatches,
  selections,
  onToggle,
  onSubmit,
  submitting,
  submitError,
  hint,
}: {
  swatches: Swatch[];
  selections: Record<string, "right" | "wrong">;
  onToggle: (swatchId: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  hint?: string;
}) {
  const anySelected = Object.keys(selections).length > 0;

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <p className="text-center text-sm text-white/55">
        {hint ?? "Tap once for right for the brand, twice for wrong, again to clear."}
      </p>
      <div className="grid grid-cols-4 gap-3">
        {swatches.map((swatch) => {
          const state = selections[swatch.id];
          return (
            <button
              key={swatch.id}
              onClick={() => onToggle(swatch.id)}
              title={swatch.label}
              className={`flex aspect-square flex-col items-center justify-end rounded-2xl border pb-1 transition ${
                state === "right" ? "border-green-400" : state === "wrong" ? "border-red-400" : "border-transparent"
              }`}
              style={{ backgroundColor: swatch.hex }}
            >
              {state && (
                <span className="rounded-md bg-black/50 px-2 py-0.5 text-xs font-bold text-white">
                  {state === "right" ? <CheckIcon /> : <CrossIcon />}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <FooterButton onClick={onSubmit} disabled={submitting || !anySelected}>{submitting ? "Saving…" : "Continue"}</FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function StageReactionInput({
  label,
  position,
  total,
  upLabel = "Yes",
  downLabel = "No",
  instruction = "Tap one.",
  reaction,
  onReaction,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  label: string;
  position: number;
  total: number;
  upLabel?: string;
  downLabel?: string;
  instruction?: string;
  reaction: "up" | "down" | null;
  onReaction: (r: "up" | "down") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div className="flex flex-col items-center gap-3 px-2 py-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-white/60">
          Moment {position} of {total}
        </p>
        <p className="font-display text-4xl leading-tight">{label}</p>
      </div>
      <p className="text-center text-lg font-medium leading-snug text-white">{instruction}</p>
      <p role="status" aria-live="polite" className="sr-only">
        {reaction ? `Selected: ${reaction === "up" ? upLabel : downLabel}` : ""}
      </p>
      <ReactionButtons reaction={reaction} onReaction={onReaction} upLabel={upLabel} downLabel={downLabel} />
      {reaction && (
        <Reveal gap={16}>
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            aria-label="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <FooterButton onClick={onSubmit} disabled={submitting}>{submitting ? "Saving…" : "Continue"}</FooterButton>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
        </Reveal>
      )}
    </div>
  );
}

export function CompetitiveRatingMatrixInput({
  competitors,
  traits,
  ratings,
  onRate,
  onSubmit,
  submitting,
  submitError,
}: {
  competitors: Competitor[];
  traits: RatingTrait[];
  ratings: Record<string, number>;
  onRate: (competitorId: string, traitId: string, value: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const cellKey = (competitorId: string, traitId: string) => `${competitorId}:${traitId}`;
  const complete = competitors.every((c) => traits.every((t) => ratings[cellKey(c.id, t.id)]));
  const totalCells = competitors.length * traits.length;
  const ratedCells = competitors.reduce(
    (sum, c) => sum + traits.filter((t) => ratings[cellKey(c.id, t.id)]).length,
    0
  );

  return (
    <div className="flex w-full max-w-md flex-col gap-5 overflow-x-auto">
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-lg font-medium leading-snug text-white">
          Rate every row from 1 to 5. <span className="text-brand">5 is best</span>, 1 is weakest.
        </p>
        <p className="text-xs font-semibold uppercase tracking-wide text-white/60">
          {ratedCells} of {totalCells} rated
        </p>
      </div>
      {competitors.map((competitor) => (
        <div key={competitor.id} className="flex flex-col gap-2">
          <p className="font-display text-xl">{competitor.name}</p>
          {traits.map((trait) => (
            <div key={trait.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 flex-1 text-sm text-white/70">{trait.label}</span>
              <div className="flex shrink-0 gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    onClick={() => onRate(competitor.id, trait.id, value)}
                    className={`h-9 w-9 rounded-xl border text-sm font-semibold transition ${
                      ratings[cellKey(competitor.id, trait.id)] === value
                        ? "select-pop glass-on"
                        : "glass text-white/70"
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <FooterButton onClick={onSubmit} disabled={submitting || !complete}>{submitting ? "Saving…" : "Continue"}</FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

// Sacred cows: one existing brand element at a time. The element is plain text
// (not a card), so nothing looks tappable except the three choices, which are
// the same radio rows as the pick-one questions, each with what it means.
// Verdict values are unchanged (keep / flexible / kill), so results and the
// strategy read as before.
type CowVerdict = "keep" | "flexible" | "kill";
const COW_OPTIONS: { value: CowVerdict; text: string; meaning: string }[] = [
  { value: "keep", text: "Keep", meaning: "Worth protecting" },
  { value: "flexible", text: "Flexible", meaning: "Could change" },
  { value: "kill", text: "Kill", meaning: "Should go" },
];

export function SacredCowsInput({
  label,
  position,
  total,
  verdict,
  onVerdict,
  onSubmit,
  submitting,
  submitError,
}: {
  label: string;
  position: number;
  total: number;
  verdict: CowVerdict | null;
  onVerdict: (v: CowVerdict) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-white/55">
          Element {position} of {total}
        </p>
        <p key={label} className="fade-up text-[1.75rem] font-light leading-tight tracking-tight text-white">
          {label}
        </p>
      </div>
      <div className="flex flex-col gap-2.5" role="radiogroup" aria-label={`What should happen to ${label}`}>
        <p className="text-center text-sm text-white/60">What should happen to it?</p>
        {COW_OPTIONS.map((opt) => {
          const selected = verdict === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                if (!selected) navigator.vibrate?.(10);
                onVerdict(opt.value);
              }}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition motion-safe:active:scale-[0.98] ${
                selected ? "select-pop glass-on" : "glass text-white/90"
              }`}
            >
              <span
                className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border ${
                  selected ? "border-white" : "border-white/40"
                }`}
              >
                {selected && <span className="h-2 w-2 rounded-full bg-white" />}
              </span>
              <span className="min-w-0 flex-1 text-[0.95rem] font-medium leading-snug">{opt.text}</span>
              <span className={`text-sm ${selected ? "text-white/85" : "text-white/55"}`}>{opt.meaning}</span>
            </button>
          );
        })}
      </div>
      <FooterButton onClick={onSubmit} disabled={submitting || !verdict} idle={!verdict}>
        {submitting ? "Saving…" : "Continue"}
      </FooterButton>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}
