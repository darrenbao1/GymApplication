"use client";

import { useEffect, useState } from "react";
import {
  closeRestNotifications,
  disableDevicePush,
  useTimerPreferences,
} from "./timer-preferences";
import { useTraining } from "./training-provider";
import { usePwaInstalled } from "./pwa-setup";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
type DeviceSupport = {
  notifications: boolean;
  vibration: boolean;
  wakeLock: boolean;
  iosNeedsInstall: boolean;
};

function toKey(publicKey: string) {
  const encoded = publicKey.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
}

export function TimerSettings() {
  const { data, mutate } = useTraining();
  const {
    preferences,
    setPreferences,
    deviceId,
    pushEnabled,
    setPushEnabled,
    enableAudio,
    playAlert,
    stopAlert,
  } = useTimerPreferences();
  const [support, setSupport] = useState<DeviceSupport | null>(null);
  const [config, setConfig] = useState<{
    available: boolean;
    publicKey: string | null;
  } | null>(null);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const installed = usePwaInstalled();

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const standalone =
        matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const ios =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setSupport({
        notifications:
          window.isSecureContext &&
          "Notification" in window &&
          "PushManager" in window &&
          "serviceWorker" in navigator,
        vibration: "vibrate" in navigator,
        wakeLock: "wakeLock" in navigator,
        iosNeedsInstall: ios && !standalone,
      });
      setPermission(
        "Notification" in window ? Notification.permission : "unsupported",
      );
    });
    let alive = true;
    void fetch("/api/push", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (alive)
          setConfig({
            available: result.available === true,
            publicKey:
              typeof result.publicKey === "string" ? result.publicKey : null,
          });
      })
      .catch(() => {
        if (alive) setConfig({ available: false, publicKey: null });
      });
    function installPrompt(event: Event) {
      event.preventDefault();
      setInstall(event as InstallEvent);
    }
    window.addEventListener("beforeinstallprompt", installPrompt);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", installPrompt);
    };
  }, []);

  async function restTimer(enabled: boolean) {
    setNotice("");
    setPending(true);
    try {
      if (!enabled) {
        if (data.restTimer)
          await mutate({ action: "cancel-rest", timerId: data.restTimer.id });
        stopAlert();
        setPreferences((previous) => ({ ...previous, autoRest: false }));
        setPushEnabled(false);
        await closeRestNotifications();
        if (deviceId) await disableDevicePush(deviceId);
        return;
      }
      setPreferences((previous) => ({ ...previous, autoRest: true }));
      // Start both capability requests from this user gesture. Denied push or
      // unavailable audio must not prevent the countdown from working.
      const audioReady = enableAudio();
      if (
        !pushEnabled &&
        support?.notifications &&
        !support.iosNeedsInstall &&
        config?.available &&
        permission !== "denied"
      )
        await enablePush();
      if (!(await audioReady))
        setNotice(
          (previous) =>
            previous ||
            "Sound may be blocked on this device. The timer still works.",
        );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not update rest. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  async function enablePush() {
    try {
      if (
        !support?.notifications ||
        !config?.available ||
        !config.publicKey ||
        !deviceId
      )
        throw new Error("Notifications are not ready on this device.");
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setNotice(
          result === "denied"
            ? "Notifications are blocked. Allow them in your browser or phone settings."
            : "Notification permission was not granted.",
        );
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (subscription?.options.applicationServerKey) {
        const actual = new Uint8Array(
          subscription.options.applicationServerKey,
        );
        const expected = toKey(config.publicKey);
        if (
          actual.length !== expected.length ||
          actual.some((value, index) => value !== expected[index])
        ) {
          await subscription.unsubscribe();
          subscription = null;
        }
      }
      subscription ??= await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toKey(config.publicKey),
      });
      const response = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribe",
          deviceId,
          subscription: subscription.toJSON(),
        }),
      });
      if (!response.ok) {
        await subscription.unsubscribe();
        throw new Error("Could not enable notifications. Please try again.");
      }
      setPushEnabled(true);
      setNotice("Notifications on. One alert when rest ends.");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not update notifications.",
      );
    }
  }

  const unavailable = support?.iosNeedsInstall
    ? "On iPhone or iPad: Share → Add to Home Screen, then open GymTracker from its icon."
    : !support?.notifications
      ? "Push notifications are unavailable in this browser. Use HTTPS or localhost."
      : !config?.available
        ? "Notifications are not set up on this server yet. Workout timers still work."
        : permission === "denied"
          ? "Notifications are blocked. Allow them in your browser or phone settings."
          : pushEnabled
            ? "Notifications on. Sound follows your device settings."
            : "Allow notifications for alerts outside the app.";
  return (
    <section className="setup-card mt-7" aria-labelledby="timer-settings-title">
      <h2 id="timer-settings-title">Timers</h2>
      <p className="hint mt-2 mb-5">Saved on this device.</p>
      <div className="grid gap-4">
        <label className="flex justify-between items-center gap-4">
          <span>Rest timer</span>
          <input
            type="checkbox"
            checked={preferences.autoRest}
            disabled={pending}
            onChange={(event) => void restTimer(event.target.checked)}
          />
        </label>
        <p className="hint">
          Starts after a set. Tries sound, vibration and notifications.
        </p>
        <label className="flex justify-between items-center gap-4">
          <span>
            Keep screen on{" "}
            <small className="muted">
              · {support?.wakeLock ? "during workout" : "unavailable"}
            </small>
          </span>
          <input
            type="checkbox"
            checked={preferences.keepScreenOn && support?.wakeLock === true}
            disabled={!support?.wakeLock || pending}
            onChange={(event) =>
              setPreferences((previous) => ({
                ...previous,
                keepScreenOn: event.target.checked,
              }))
            }
          />
        </label>
        {preferences.autoRest && (
          <button
            className="btn"
            disabled={pending}
            onClick={async () => {
              setNotice("");
              await enableAudio();
              await playAlert();
              setNotice("In-app test only. Push alerts run when rest ends.");
            }}
          >
            Test sound &amp; vibration
          </button>
        )}
      </div>
      {preferences.autoRest && (
        <div className="mt-5">
          <p className="hint">{unavailable}</p>
          {!pushEnabled && (
            <button
              className="btn full mt-3"
              disabled={
                pending ||
                !support?.notifications ||
                support.iosNeedsInstall ||
                !config?.available ||
                !deviceId ||
                permission === "denied"
              }
              onClick={async () => {
                setPending(true);
                setNotice("");
                try {
                  await enablePush();
                } finally {
                  setPending(false);
                }
              }}
            >
              Allow notifications
            </button>
          )}
        </div>
      )}
      {notice && (
        <p className="notice mt-4" role="status">
          {notice}
        </p>
      )}
      {installed === false && (
        <>
          <div className="divider" />
          <h3>Install GymTracker</h3>
          {install ? (
            <button
              className="btn full mt-3"
              onClick={async () => {
                await install.prompt();
                await install.userChoice;
                setInstall(null);
              }}
            >
              Install app
            </button>
          ) : (
            <p className="hint mt-2">
              Use your browser’s Install app option. On iPhone: Share → Add to
              Home Screen.
            </p>
          )}
        </>
      )}
    </section>
  );
}
