"use client";

import { useEffect, useRef, useState } from "react";
import {
  elapsedSeconds,
  formatDuration,
  remainingSeconds,
} from "@/lib/timer-display";
import { useTraining } from "./training-provider";
import {
  closeRestNotifications,
  useTimerPreferences,
} from "./timer-preferences";

export function useWorkoutWakeLock() {
  const { preferences } = useTimerPreferences();
  useEffect(() => {
    if (!preferences.keepScreenOn || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = async () => {
      if (document.hidden || disposed || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (disposed || document.hidden) await next.release();
        else lock = next;
      } catch {
        /* The OS may refuse/revoke wake lock, for example in low power mode. */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [preferences.keepScreenOn]);
}

function useNow(enabled = true) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    const first = requestAnimationFrame(tick);
    const interval = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [enabled]);
  return now;
}

export function WorkoutClock({ startedAt }: { startedAt: string }) {
  const { serverOffset } = useTraining();
  const now = useNow();
  return (
    <span
      className="workout-clock mono"
      data-testid="workout-elapsed"
      aria-label="Workout time"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M12 7v5l3 2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </svg>
      {now === null
        ? "–:––"
        : formatDuration(elapsedSeconds(startedAt, now + serverOffset))}
    </span>
  );
}

export function RestTimerLifecycle() {
  const { data, refreshRestTimer, serverOffset } = useTraining();
  const { deviceId, playAlert, stopAlert, pushEnabled } = useTimerPreferences();
  const sounded = useRef(new Set<string>());
  const timer = data.restTimer;
  const now = useNow(Boolean(timer));
  const left =
    timer && now !== null
      ? remainingSeconds(timer.endsAt, now + serverOffset)
      : null;

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void refreshRestTimer();
    };
    const message = (event: MessageEvent) => {
      if (event.data?.type === "REST_PUSH_SHOWN") {
        sounded.current.add(event.data.timerId);
        refresh();
      }
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    navigator.serviceWorker?.addEventListener("message", message);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      navigator.serviceWorker?.removeEventListener("message", message);
    };
  }, [refreshRestTimer]);

  useEffect(() => {
    if (
      !timer ||
      left !== 0 ||
      document.hidden ||
      timer.deviceId !== deviceId ||
      sounded.current.has(timer.id)
    )
      return;
    sounded.current.add(timer.id);
    // Persist acknowledgment of this local cue across reloads. A push-enabled
    // device uses the OS notification as its cue to avoid duplicate sounds.
    const key = `socialgym-rest-cue:${timer.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* Private mode may disable storage. */
    }
    if (!pushEnabled) void playAlert();
  }, [timer, left, deviceId, playAlert, pushEnabled]);

  useEffect(() => () => stopAlert(), [stopAlert, timer?.id]);

  return null;
}

export function RestCountdown({ flush }: { flush: () => Promise<void> }) {
  const { data, busy, mutate, serverOffset } = useTraining();
  const { stopAlert } = useTimerPreferences();
  const timer = data.restTimer;
  const now = useNow(Boolean(timer));
  const left =
    timer && now !== null
      ? remainingSeconds(timer.endsAt, now + serverOffset)
      : null;
  const [expanded, setExpanded] = useState(false);
  const island = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (!island.current?.contains(event.target as Node)) setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  if (!timer) return null;
  async function act(action: "extend-rest" | "cancel-rest" | "ack-rest") {
    try {
      await flush();
      stopAlert();
      if (action === "extend-rest")
        await mutate({
          action,
          timerId: timer!.id,
          expectedVersion: timer!.version,
        });
      else await mutate({ action, timerId: timer!.id });
      setExpanded(false);
      if (action !== "extend-rest") {
        await closeRestNotifications(timer!.id);
      }
    } catch {
      /* Shared request error preserves the current rest state. */
    }
  }
  return (
    <aside
      ref={island}
      className="rest-island"
      data-testid="rest-timer"
      aria-label="Rest timer"
    >
      <div className="rest-island-main">
        <button
          ref={toggle}
          type="button"
          className="rest-island-toggle"
          aria-label="Rest timer controls"
          aria-expanded={expanded}
          aria-controls="rest-island-controls"
          onClick={() => setExpanded((value) => !value)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle
              cx="12"
              cy="13"
              r="8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path
              d="M9 2h6m-3 0v3m0 4v4l3 2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
          </svg>
          <span role="status">{left === 0 ? "Rest done" : "Rest"}</span>
          <strong className="mono" data-testid="rest-remaining">
            {left === null
              ? "–:––"
              : left === 0
                ? "Ready"
                : formatDuration(left)}
          </strong>
          <svg
            className={expanded ? "rest-chevron expanded" : "rest-chevron"}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              d="m7 10 5 5 5-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
          </svg>
        </button>
        {left === 0 && (
          <button
            className="rest-island-ok"
            disabled={busy}
            onClick={() => void act("ack-rest")}
          >
            OK
          </button>
        )}
      </div>
      {expanded && (
        <div className="rest-island-panel" id="rest-island-controls">
          <p className="rest-origin">
            {timer.exerciseName} · Set {timer.setIndex + 1}
          </p>
          {left !== 0 && (
            <div className="rest-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => void act("extend-rest")}
              >
                +30s
              </button>
              <button
                className="btn"
                aria-label="Skip rest"
                disabled={busy}
                onClick={() => void act("cancel-rest")}
              >
                Skip
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
