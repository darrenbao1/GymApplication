"use client";

import { useEffect, useState } from "react";
import { closeRestNotifications, disableDevicePush, useTimerPreferences } from "./timer-preferences";
import { useTraining } from "./training-provider";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type DeviceSupport = { notifications: boolean; vibration: boolean; wakeLock: boolean; iosNeedsInstall: boolean };

function toKey(publicKey: string) {
  const encoded = publicKey.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
}

export function TimerSettings() {
  const { data, mutate } = useTraining();
  const { preferences, setPreferences, deviceId, pushEnabled, setPushEnabled, enableAudio, playAlert, stopAlert } = useTimerPreferences();
  const [support, setSupport] = useState<DeviceSupport | null>(null);
  const [config, setConfig] = useState<{ available: boolean; publicKey: string | null } | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [install, setInstall] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setSupport({ notifications: window.isSecureContext && "Notification" in window && "PushManager" in window && "serviceWorker" in navigator, vibration: "vibrate" in navigator, wakeLock: "wakeLock" in navigator, iosNeedsInstall: ios && !standalone });
      setPermission("Notification" in window ? Notification.permission : "unsupported");
    });
    let alive = true;
    void fetch("/api/push", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (alive) setConfig({ available: result.available === true, publicKey: typeof result.publicKey === "string" ? result.publicKey : null });
    }).catch(() => { if (alive) setConfig({ available: false, publicKey: null }); });
    function installPrompt(event: Event) { event.preventDefault(); setInstall(event as InstallEvent); }
    window.addEventListener("beforeinstallprompt", installPrompt);
    return () => { alive = false; cancelAnimationFrame(frame); window.removeEventListener("beforeinstallprompt", installPrompt); };
  }, []);

  async function autoRest(enabled: boolean) {
    setNotice(""); setPending(true);
    try {
      if (!enabled && data.restTimer) {
        await mutate({ action: "cancel-rest", timerId: data.restTimer.id });
        await closeRestNotifications(data.restTimer.id);
      }
      setPreferences(previous => ({ ...previous, autoRest: enabled }));
      if (!enabled) stopAlert();
    } catch { setNotice("Could not stop rest. Please try again."); }
    finally { setPending(false); }
  }

  async function togglePush() {
    setPending(true); setNotice("");
    try {
      if (pushEnabled) {
        try { await disableDevicePush(deviceId); } finally { setPushEnabled(false); }
        setNotice("Push notifications are off.");
        return;
      }
      if (!support?.notifications || !config?.available || !config.publicKey || !deviceId) throw new Error("Notifications are not ready on this device.");
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") { setNotice(result === "denied" ? "Notifications are blocked. Allow them in your browser or phone settings." : "Notification permission was not granted."); return; }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (subscription?.options.applicationServerKey) {
        const actual = new Uint8Array(subscription.options.applicationServerKey);
        const expected = toKey(config.publicKey);
        if (actual.length !== expected.length || actual.some((value, index) => value !== expected[index])) { await subscription.unsubscribe(); subscription = null; }
      }
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(config.publicKey) });
      const response = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "subscribe", deviceId, subscription: subscription.toJSON() }) });
      if (!response.ok) { await subscription.unsubscribe(); throw new Error("Could not enable notifications. Please try again."); }
      setPushEnabled(true); setNotice("One notification when rest ends. No reminders.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not update notifications."); }
    finally { setPending(false); }
  }

  async function sound(enabled: boolean) {
    setNotice("");
    if (enabled && !await enableAudio()) { setNotice("Sound is blocked on this browser. Try testing sound again after interacting with the app."); return; }
    setPreferences(previous => ({ ...previous, sound: enabled }));
    if (!enabled) stopAlert();
  }

  const unavailable = support?.iosNeedsInstall ? "On iPhone or iPad: Share → Add to Home Screen, then open SocialGym from its icon." : !support?.notifications ? "Push notifications are unavailable in this browser. Use HTTPS or localhost." : !config?.available ? "Notifications are not set up on this server yet. Workout timers still work." : permission === "denied" ? "Notifications are blocked. Allow them in your browser or phone settings." : "One notification when rest ends. Sound and vibration follow your phone settings.";
  return <section className="setup-card mt-7" aria-labelledby="timer-settings-title">
    <h2 id="timer-settings-title">Timers</h2><p className="hint mt-2 mb-5">Saved on this device.</p>
    <div className="grid gap-4">
      <label className="flex justify-between items-center gap-4"><span>Auto rest</span><input type="checkbox" checked={preferences.autoRest} disabled={pending} onChange={event => void autoRest(event.target.checked)} /></label>
      <label className="flex justify-between items-center gap-4"><span>Sound <small className="muted">· in app</small></span><input type="checkbox" checked={preferences.sound} disabled={pending} onChange={event => void sound(event.target.checked)} /></label>
      <label className="flex justify-between items-center gap-4"><span>Vibrate <small className="muted">· {support?.vibration ? "in app" : "unavailable"}</small></span><input type="checkbox" checked={preferences.vibrate && support?.vibration === true} disabled={!support?.vibration || pending} onChange={event => setPreferences(previous => ({ ...previous, vibrate: event.target.checked }))} /></label>
      <label className="flex justify-between items-center gap-4"><span>Keep screen on <small className="muted">· {support?.wakeLock ? "during workout" : "unavailable"}</small></span><input type="checkbox" checked={preferences.keepScreenOn && support?.wakeLock === true} disabled={!support?.wakeLock || pending} onChange={event => setPreferences(previous => ({ ...previous, keepScreenOn: event.target.checked }))} /></label>
      <button className="btn" disabled={pending} onClick={async () => { setNotice(""); if (preferences.sound && !await enableAudio()) { setNotice("Sound is blocked on this browser."); return; } await playAlert(); setNotice(!preferences.sound && (!preferences.vibrate || !support?.vibration) ? "Choose sound or vibration to test an alert." : "In-app alert tested. This does not send a push notification. Device settings may mute it."); }}>Test sound &amp; vibration</button>
    </div>
    <div className="divider" /><h3>Push notifications</h3><p className="hint mt-2 mb-4">{unavailable}</p>
    <button className="btn full" disabled={pending || (!pushEnabled && (!support?.notifications || support.iosNeedsInstall || !config?.available || !deviceId || permission === "denied"))} onClick={() => void togglePush()}>{pushEnabled ? "Disable notifications" : "Enable notifications"}</button>
    <p className="hint mt-3">A connection is needed. Delivery can be delayed; no repeating alarm.</p>
    {notice && <p className="notice mt-4" role="status">{notice}</p>}
    <div className="divider" /><h3>Install SocialGym</h3>
    {install ? <button className="btn full mt-3" onClick={async () => { await install.prompt(); await install.userChoice; setInstall(null); }}>Install app</button> : <p className="hint mt-2">Use your browser’s Install app option. On iPhone: Share → Add to Home Screen.</p>}
  </section>;
}
