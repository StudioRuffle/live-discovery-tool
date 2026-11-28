"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// A freshly recorded voice note, held in memory until the answer is
// submitted (only then is it uploaded).
export interface AudioClip {
  blob: Blob;
  seconds: number;
}

// A note that's already been uploaded and saved with the attendee's answer.
export interface SavedAudio {
  url: string;
  seconds: number;
}

const MAX_SECONDS = 180;
const METER_BARS = 14;

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  return `${m}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

// Prefer opus in webm (Chrome/Firefox/Edge), fall back to mp4 (Safari, iOS).
function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

const buttonClass =
  "glass flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold text-white/85 hover:text-white disabled:opacity-40 motion-safe:active:scale-[0.98]";

// "Or record a voice note" for a text question: tap to record (up to 3
// minutes), stop, listen back, re-record or remove. Renders nothing at all
// if this browser can't record, so typing is always the fallback.
export function AudioRecorder({
  clip,
  saved,
  onClip,
  onRemove,
}: {
  clip: AudioClip | null;
  saved: SavedAudio | null;
  onClip: (clip: AudioClip) => void;
  onRemove: () => void;
}) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Spoken (not shown) status for screen readers: the recorder swaps between
  // three different layouts, so without this a state change is silent.
  const [announcement, setAnnouncement] = useState("");
  const startButtonRef = useRef<HTMLButtonElement | null>(null);
  const stopButtonRef = useRef<HTMLButtonElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Where keyboard focus should land once the next layout has rendered - each
  // layout replaces the button the user just pressed, which would otherwise
  // drop focus back to the top of the page.
  const focusNext = useRef<"audio" | "start" | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Live level meter: an analyser on the mic stream drives the bars directly
  // (no React re-render per frame).
  const audioContextRef = useRef<AudioContext | null>(null);
  const frameRef = useRef<number | null>(null);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);

  function stopMeter() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
  }

  function startMeter(stream: MediaStream) {
    try {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 64;
      context.createMediaStreamSource(stream).connect(analyser);
      audioContextRef.current = context;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const draw = () => {
        analyser.getByteFrequencyData(data);
        barRefs.current.forEach((bar, i) => {
          if (!bar) return;
          const level = data[Math.min(data.length - 1, 1 + i)] / 255;
          bar.style.height = `${4 + level * 26}px`;
        });
        frameRef.current = requestAnimationFrame(draw);
      };
      draw();
    } catch {
      // No meter is fine - recording itself is unaffected.
    }
  }

  useEffect(() => {
    // Capability check needs the browser, so it can only run after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(
      typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia)
    );
  }, []);

  // Object URL for playing back the fresh recording. Not revoked on change:
  // a handful of small recordings per session is negligible, and revoking in
  // an effect cleanup breaks the URL under React's dev double-mount.
  const previewUrl = useMemo(() => (clip ? URL.createObjectURL(clip.blob) : null), [clip]);

  // Never leave the mic open if the attendee navigates away mid-recording.
  useEffect(() => {
    return () => {
      stopMeter();
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const playbackUrl = previewUrl ?? saved?.url ?? null;

  useEffect(() => {
    if (recording) {
      stopButtonRef.current?.focus();
    } else if (focusNext.current === "audio" && playbackUrl) {
      audioRef.current?.focus();
      focusNext.current = null;
    } else if (focusNext.current === "start" && !playbackUrl) {
      startButtonRef.current?.focus();
      focusNext.current = null;
    }
  }, [recording, playbackUrl]);

  function remove() {
    focusNext.current = "start";
    setAnnouncement("Voice note removed.");
    onRemove();
  }

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const seconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "audio/webm" });
        stream.getTracks().forEach((t) => t.stop());
        onClip({ blob, seconds });
      };
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      recorder.start();
      startMeter(stream);
      setElapsed(0);
      setRecording(true);
      setAnnouncement(
        `Recording started. It will stop by itself after ${MAX_SECONDS / 60} minutes. Use the Stop button when you're done.`
      );
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(secs);
        if (secs >= MAX_SECONDS) stop();
      }, 250);
    } catch {
      setError("Couldn't use the microphone. Check your browser's permission, or just type your answer.");
    }
  }

  function stop() {
    stopMeter();
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    focusNext.current = "audio";
    setAnnouncement("Recording stopped. Your voice note is ready to play back.");
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  }

  if (!supported) return null;

  const seconds = clip?.seconds ?? saved?.seconds ?? 0;

  const liveRegion = (
    <p role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  );

  if (recording) {
    return (
      <>
      {liveRegion}
      <div className="flex items-center justify-between gap-3 glass-on-soft rounded-2xl px-4 py-3">
        <span className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-white">
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-brand" aria-hidden="true" />
          <span className="tabular-nums">{formatTime(elapsed)}</span>
          <span className="flex h-8 items-center gap-[3px]" aria-hidden="true">
            {Array.from({ length: METER_BARS }).map((_, i) => (
              <span
                key={i}
                ref={(el) => {
                  barRefs.current[i] = el;
                }}
                className="w-[3px] rounded-full bg-brand transition-[height] duration-75"
                style={{ height: 4 }}
              />
            ))}
          </span>
        </span>
        <button
          ref={stopButtonRef}
          type="button"
          onClick={stop}
          aria-label="Stop recording"
          className="glass-btn h-10 rounded-xl px-5 text-sm font-medium"
        >
          Stop
        </button>
      </div>
      </>
    );
  }

  if (playbackUrl) {
    return (
      <>
      {liveRegion}
      <div className="glass-still flex flex-col gap-2 rounded-2xl px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-white/45">
          Voice note · {formatTime(seconds)}
        </p>
        <audio
          ref={audioRef}
          controls
          src={playbackUrl}
          aria-label={`Play back your voice note, ${formatTime(seconds)} long`}
          className="h-10 w-full"
        />
        <div className="flex gap-2">
          <button type="button" onClick={start} aria-label="Re-record voice note" className={buttonClass}>
            Re-record
          </button>
          <button type="button" onClick={remove} aria-label="Remove voice note" className={buttonClass}>
            Remove
          </button>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
    {liveRegion}
    <div className="flex flex-col gap-2">
      <button ref={startButtonRef} type="button" onClick={start} className={buttonClass}>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
        Or record a voice note
      </button>
      <p className="text-center text-xs text-white/40">Only the Studio Ruffle team will hear this.</p>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
    </>
  );
}
