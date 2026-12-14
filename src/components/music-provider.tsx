"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const MUSIC_SRC = "/music/ambient.mp3";
const TARGET_VOLUME = 0.35;
const FADE_IN_MS = 350;
const FADE_OUT_MS = 250;
const MUSIC_PREFERENCE_KEY = "sotro_ambient_music_enabled";
const MUSIC_PREFERENCE_EVENT = "sotro:music-preference-change";

function readMusicPreference(): boolean {
  try {
    const saved = window.localStorage.getItem(MUSIC_PREFERENCE_KEY);
    return saved === null || saved === "true";
  } catch {
    return true;
  }
}

function subscribeMusicPreference(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(MUSIC_PREFERENCE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(MUSIC_PREFERENCE_EVENT, onChange);
  };
}

function saveMusicPreference(enabled: boolean) {
  try {
    window.localStorage.setItem(MUSIC_PREFERENCE_KEY, String(enabled));
  } catch {
    // Playback still follows the current session if storage is unavailable.
  }
  window.dispatchEvent(new Event(MUSIC_PREFERENCE_EVENT));
}

function getServerMusicPreference() {
  return true;
}

interface MusicContextValue {
  isEnabled: boolean;
  toggleMusic: () => void;
}

const MusicContext = createContext<MusicContextValue | null>(null);

/**
 * Starts enabled on first use, then restores each device's saved preference.
 */
export function MusicProvider({ children }: { children: ReactNode }) {
  const isEnabled = useSyncExternalStore(
    subscribeMusicPreference,
    readMusicPreference,
    getServerMusicPreference,
  );

  const isEnabledRef = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const isPlayingPendingRef = useRef(false);
  const cleanupUnlockRef = useRef<(() => void) | null>(null);
  const startPlaybackRef = useRef<() => void>(() => {});

  const cancelFade = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearUnlockListeners = useCallback(() => {
    if (cleanupUnlockRef.current) {
      cleanupUnlockRef.current();
      cleanupUnlockRef.current = null;
    }
  }, []);

  const fadeVolume = useCallback(
    (
      audio: HTMLAudioElement,
      targetVolume: number,
      durationMs: number,
      onComplete?: () => void,
    ) => {
      cancelFade();
      const startVolume = Number.isFinite(audio.volume) ? audio.volume : 0;
      const clampedTarget = Math.min(1, Math.max(0, targetVolume));
      if (durationMs <= 0 || Math.abs(clampedTarget - startVolume) < 0.005) {
        audio.volume = clampedTarget;
        onComplete?.();
        return;
      }

      const startTime = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        audio.volume = Math.min(
          1,
          Math.max(0, startVolume + (clampedTarget - startVolume) * progress),
        );
        if (progress < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          onComplete?.();
        }
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [cancelFade],
  );

  const getOrCreateAudio = useCallback((): HTMLAudioElement => {
    if (audioRef.current) {
      return audioRef.current;
    }

    const audio = new Audio(MUSIC_SRC);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;

    audio.onerror = () => {
      cancelFade();
      isPlayingPendingRef.current = false;
      clearUnlockListeners();
      isEnabledRef.current = false;
      saveMusicPreference(false);
    };

    audioRef.current = audio;
    return audio;
  }, [cancelFade, clearUnlockListeners]);

  const startPlayback = useCallback(() => {
    if (typeof window === "undefined") return;
    const audio = getOrCreateAudio();

    if (audio.error) {
      audio.load();
    }

    if (!audio.paused) {
      fadeVolume(audio, TARGET_VOLUME, FADE_IN_MS);
      return;
    }

    if (isPlayingPendingRef.current) return;
    isPlayingPendingRef.current = true;
    audio.volume = 0;

    const armUnlock = () => {
      if (cleanupUnlockRef.current) return;
      const handleFirstGesture = () => {
        clearUnlockListeners();
        if (isEnabledRef.current) {
          startPlaybackRef.current();
        }
      };
      window.addEventListener("pointerdown", handleFirstGesture, {
        capture: true,
        once: true,
      });
      window.addEventListener("touchstart", handleFirstGesture, {
        capture: true,
        once: true,
      });
      window.addEventListener("keydown", handleFirstGesture, {
        capture: true,
        once: true,
      });
      cleanupUnlockRef.current = () => {
        window.removeEventListener("pointerdown", handleFirstGesture, {
          capture: true,
        });
        window.removeEventListener("touchstart", handleFirstGesture, {
          capture: true,
        });
        window.removeEventListener("keydown", handleFirstGesture, {
          capture: true,
        });
      };
    };

    audio
      .play()
      .then(() => {
        isPlayingPendingRef.current = false;
        clearUnlockListeners();
        if (!isEnabledRef.current) {
          audio.pause();
          audio.volume = 0;
          return;
        }
        fadeVolume(audio, TARGET_VOLUME, FADE_IN_MS);
      })
      .catch((error: unknown) => {
        isPlayingPendingRef.current = false;
        const isAutoplayBlocked =
          error instanceof DOMException && error.name === "NotAllowedError";
        if (isAutoplayBlocked && isEnabledRef.current) {
          armUnlock();
          return;
        }
        clearUnlockListeners();
        isEnabledRef.current = false;
        saveMusicPreference(false);
      });
  }, [clearUnlockListeners, fadeVolume, getOrCreateAudio]);

  const stopPlayback = useCallback(() => {
    clearUnlockListeners();
    isPlayingPendingRef.current = false;
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      cancelFade();
      audio.volume = 0;
      return;
    }
    fadeVolume(audio, 0, FADE_OUT_MS, () => {
      audio.pause();
      audio.volume = 0;
    });
  }, [cancelFade, clearUnlockListeners, fadeVolume]);

  const setMusicEnabled = useCallback((next: boolean) => {
    isEnabledRef.current = next;
    saveMusicPreference(next);
  }, []);

  const toggleMusic = useCallback(() => {
    setMusicEnabled(!isEnabledRef.current);
  }, [setMusicEnabled]);

  useEffect(() => {
    startPlaybackRef.current = startPlayback;
  }, [startPlayback]);

  useEffect(() => {
    isEnabledRef.current = isEnabled;
    if (isEnabled) {
      startPlayback();
    } else {
      stopPlayback();
    }
  }, [isEnabled, startPlayback, stopPlayback]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const { mediaSession } = navigator;
    try {
      mediaSession.metadata = new MediaMetadata({
        title: "Nhạc nền Sổ Trọ",
      });
      mediaSession.playbackState = isEnabled ? "playing" : "paused";
    } catch {
      // Ignore browsers with partial MediaSession support
    }
  }, [isEnabled]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const { mediaSession } = navigator;
    try {
      mediaSession.setActionHandler("play", () => setMusicEnabled(true));
      mediaSession.setActionHandler("pause", () => setMusicEnabled(false));
    } catch {
      // Ignore unsupported MediaSession action handlers
    }

    return () => {
      try {
        mediaSession.setActionHandler("play", null);
        mediaSession.setActionHandler("pause", null);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [setMusicEnabled]);

  useEffect(() => {
    return () => {
      cancelFade();
      clearUnlockListeners();
      const audio = audioRef.current;
      if (audio) {
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        audioRef.current = null;
      }
    };
  }, [cancelFade, clearUnlockListeners]);

  const contextValue = useMemo(
    () => ({ isEnabled, toggleMusic }),
    [isEnabled, toggleMusic],
  );

  return (
    <MusicContext.Provider value={contextValue}>
      {children}
    </MusicContext.Provider>
  );
}

/** Returns ambient music playback state and 1-tap toggle action inside `MusicProvider`. */
export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) {
    throw new Error("useMusic must be used inside MusicProvider");
  }
  return ctx;
}
