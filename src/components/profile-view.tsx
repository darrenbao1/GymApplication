"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { useTraining } from "./training-provider";
import { SettingsPanel } from "./settings-panel";
import { Icon } from "./icon";
import { TimerSettings } from "./timer-settings";
import { disableDevicePush, useTimerPreferences } from "./timer-preferences";

export function ProfileView() {
  const { data, mutate, busy, setError } = useTraining();
  const router = useRouter();
  const { deviceId, setPushEnabled, stopAlert } = useTimerPreferences();
  const [profile, setProfile] = useState(data.profile);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(profile) !== JSON.stringify(data.profile);
  async function save() {
    try {
      await mutate({ action: "save-profile", profile });
      setSaved(true);
    } catch {
      /* Shared error banner. */
    }
  }
  return (
    <section className="profile-page">
      <header className="flex items-center gap-4 mb-7">
        <span className="avatar">
          {data.user.name.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1>{data.user.name}</h1>
          <p className="muted text-xs mt-1 break-all">{data.user.email}</p>
        </div>
      </header>
      <SettingsPanel
        unitsOnly
        value={profile}
        onChange={(p) => {
          setProfile(p);
          setSaved(false);
        }}
        disabled={busy}
      />
      <button
        className="btn primary full mt-5"
        disabled={busy || !dirty}
        onClick={() => void save()}
      >
        <Icon name="check" />
        {saved ? "Saved" : "Save settings"}
      </button>
      <TimerSettings />
      <button
        className="btn full mt-3"
        disabled={busy}
        onClick={async () => {
          try {
            stopAlert();
            try {
              if (deviceId) await disableDevicePush(deviceId);
            } catch {
              /* Browser unsubscribe and server-side session checks prevent stale alerts. */
            }
            setPushEnabled(false);
            const result = await authClient.signOut();
            if (result.error) throw new Error();
            router.replace("/");
            router.refresh();
          } catch {
            setError("Could not sign out. Try again.");
          }
        }}
      >
        <Icon name="logout" />
        Sign out
      </button>
    </section>
  );
}
