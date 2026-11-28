"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

// Present mode for the live room screen: the deck fills the whole screen and
// shows only what the room needs to see. The controls fade away when the
// mouse is still. Names on/off lives here too, so it stays reachable.

interface PresentValue {
  present: boolean;
  setPresent: (v: boolean) => void;
  names: boolean;
  setNames: (v: boolean) => void;
  // Show each result as it arrives instead of holding it for a reveal.
  liveResults: boolean;
  setLiveResults: (v: boolean) => void;
}

const PresentContext = createContext<PresentValue>({
  present: false,
  setPresent: () => {},
  names: true,
  setNames: () => {},
  liveResults: false,
  setLiveResults: () => {},
});

export function usePresent(): PresentValue {
  return useContext(PresentContext);
}

export function PresentProvider({ children }: { children: React.ReactNode }) {
  const [present, setPresentState] = useState(false);
  const [names, setNames] = useState(true);
  const [liveResults, setLiveResults] = useState(false);
  const enteredFullscreen = useRef(false);

  const setPresent = useCallback((v: boolean) => {
    setPresentState(v);
    try {
      if (v) {
        document.documentElement
          .requestFullscreen?.()
          .then(() => {
            enteredFullscreen.current = true;
          })
          .catch(() => {});
      } else if (document.fullscreenElement) {
        enteredFullscreen.current = false;
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      // Fullscreen isn't available; present mode still fills the window.
    }
  }, []);

  useEffect(() => {
    if (!present) return;
    // Bigger type for a room, and no page scroll behind the overlay.
    const root = document.documentElement;
    const before = { size: root.style.fontSize, overflow: document.body.style.overflow };
    root.style.fontSize = "105%";
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.fullscreenElement) setPresentState(false);
    }
    function onFullscreen() {
      // Esc in fullscreen leaves fullscreen first; leave present mode with it.
      if (!document.fullscreenElement && enteredFullscreen.current) {
        enteredFullscreen.current = false;
        setPresentState(false);
      }
    }
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      root.style.fontSize = before.size;
      document.body.style.overflow = before.overflow;
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [present]);

  return <PresentContext.Provider value={{ present, setPresent, names, setNames, liveResults, setLiveResults }}>{children}</PresentContext.Provider>;
}
