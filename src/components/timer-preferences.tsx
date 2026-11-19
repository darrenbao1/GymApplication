"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Dispatch, SetStateAction } from "react";
import { normalizeTimerPreferences } from "@/lib/timer-preferences";
import type { TimerPreferences } from "@/lib/timer-preferences";

const DEFAULTS = normalizeTimerPreferences(null);
const PREFS_KEY = "socialgym_timer_preferences";
const DEVICE_KEY = "socialgym_device_id";

interface TimerContext {
  preferences: TimerPreferences;
  setPreferences: Dispatch<SetStateAction<TimerPreferences>>;
  deviceId: string;
  pushEnabled: boolean;
  setPushEnabled: Dispatch<SetStateAction<boolean>>;
  enableAudio: () => Promise<boolean>;
  playAlert: () => Promise<void>;
  stopAlert: () => void;
}
const Context = createContext<TimerContext | null>(null);

function readPreferences(): TimerPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return normalizeTimerPreferences(saved);
  } catch {
    return DEFAULTS;
  }
}

export function TimerPreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [preferences, updatePreferences] = useState(DEFAULTS);
  const [deviceId, setDeviceId] = useState("");
  const deviceRef = useRef("");
  const [pushEnabled, setPushEnabled] = useState(false);
  const preferencesRef = useRef(DEFAULTS);
  const audio = useRef<AudioContext | null>(null);
  const oscillator = useRef<OscillatorNode | null>(null);

  const setPreferences = useCallback<
    Dispatch<SetStateAction<TimerPreferences>>
  >((value) => {
    const next = normalizeTimerPreferences(
      typeof value === "function" ? value(preferencesRef.current) : value,
    );
    preferencesRef.current = next;
    updatePreferences(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* Preferences still work for this visit. */
    }
  }, []);

  const stopAlert = useCallback(() => {
    try {
      oscillator.current?.stop();
    } catch {
      /* The short tone may already have ended. */
    }
    oscillator.current = null;
    if ("vibrate" in navigator) navigator.vibrate(0);
  }, []);

  const enableAudio = useCallback(async () => {
    try {
      if (!("AudioContext" in window)) return false;
      audio.current ??= new AudioContext();
      await audio.current.resume();
      return audio.current.state === "running";
    } catch {
      return false;
    }
  }, []);

  const playAlert = useCallback(async () => {
    stopAlert();
    const current = preferencesRef.current;
    if (current.vibrate && "vibrate" in navigator)
      navigator.vibrate([160, 80, 160]);
    const context = audio.current;
    if (!current.sound || !context || context.state !== "running") return;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = "sine";
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0, context.currentTime);
    volume.gain.linearRampToValueAtTime(0.18, context.currentTime + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.45);
    tone.connect(volume);
    volume.connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + 0.5);
    oscillator.current = tone;
    tone.onended = () => {
      tone.disconnect();
      volume.disconnect();
      if (oscillator.current === tone) oscillator.current = null;
    };
  }, [stopAlert]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const loaded = readPreferences();
      preferencesRef.current = loaded;
      updatePreferences(loaded);
      let id: string = crypto.randomUUID();
      try {
        const saved = localStorage.getItem(DEVICE_KEY);
        if (
          saved &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            saved,
          )
        )
          id = saved;
        else localStorage.setItem(DEVICE_KEY, id);
      } catch {
        /* A temporary ID still permits this workout to work. */
      }
      setDeviceId(id);
      deviceRef.current = id;
      refreshPush();
    });
    function syncPreferences(event: StorageEvent) {
      if (event.key !== PREFS_KEY) return;
      const loaded = readPreferences();
      preferencesRef.current = loaded;
      updatePreferences(loaded);
    }
    let alive = true;
    function refreshPush() {
      if (
        !deviceRef.current ||
        !window.isSecureContext ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      )
        return;
      void navigator.serviceWorker.ready
        .then((registration) => registration.pushManager.getSubscription())
        .then(async (subscription) => {
          if (!subscription || Notification.permission !== "granted") {
            if (alive) setPushEnabled(false);
            return;
          }
          const response = await fetch(
            `/api/push?deviceId=${encodeURIComponent(deviceRef.current)}`,
            { cache: "no-store" },
          );
          const result = response.ok ? await response.json() : null;
          if (alive)
            setPushEnabled(
              result?.available === true && result?.enabled === true,
            );
        })
        .catch(() => {
          if (alive) setPushEnabled(false);
        });
    }
    refreshPush();
    window.addEventListener("storage", syncPreferences);
    window.addEventListener("focus", refreshPush);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("storage", syncPreferences);
      window.removeEventListener("focus", refreshPush);
      stopAlert();
      const context = audio.current;
      audio.current = null;
      void context?.close();
    };
  }, [stopAlert]);

  return (
    <Context.Provider
      value={{
        preferences,
        setPreferences,
        deviceId,
        pushEnabled,
        setPushEnabled,
        enableAudio,
        playAlert,
        stopAlert,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useTimerPreferences() {
  const context = useContext(Context);
  if (!context) throw new Error("TimerPreferencesProvider is required");
  return context;
}

export async function closeRestNotifications(timerId?: string) {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const notifications = await registration?.getNotifications(
    timerId ? { tag: `rest:${timerId}` } : {},
  );
  notifications?.forEach((notification) => notification.close());
}

export async function disableDevicePush(deviceId: string) {
  let failed = false;
  try {
    const response = await fetch("/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "unsubscribe", deviceId }),
    });
    failed = !response.ok && response.status !== 401;
  } catch {
    failed = true;
  }
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
    await closeRestNotifications();
  }
  if (failed)
    throw new Error(
      "Push is off on this device. Reconnect to finish removing it from your account.",
    );
}
