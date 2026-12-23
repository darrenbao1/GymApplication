"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { useTraining } from "./training-provider";
import { SettingsPanel } from "./settings-panel";
import { Icon } from "./icon";
import { TimerSettings } from "./timer-settings";
import { disableDevicePush, useTimerPreferences } from "./timer-preferences";

function googleAvatar(image: string | null | undefined) {
  if (!image) return null;
  try {
    const url = new URL(image);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.hostname.endsWith(".googleusercontent.com")
    )
      return url.href;
  } catch {
    // An invalid URL leaves the initials visible.
  }
  return null;
}

export function ProfileView({ image }: { image?: string | null }) {
  const { data, mutate, busy, setError } = useTraining();
  const router = useRouter();
  const { deviceId, setPushEnabled, stopAlert } = useTimerPreferences();
  const [profile, setProfile] = useState(data.profile);
  const [saved, setSaved] = useState(false);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const avatar = googleAvatar(image);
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
      <header className="track-band profile-heading">
        <span className="avatar">
          {avatar && avatar !== failedImage ? (
            <Image
              src={avatar}
              alt=""
              width={44}
              height={44}
              unoptimized
              referrerPolicy="no-referrer"
              onError={() => setFailedImage(avatar)}
            />
          ) : (
            data.user.name.slice(0, 2).toUpperCase()
          )}
        </span>
        <div className="min-w-0">
          <h1>{data.user.name}</h1>
          <p className="muted text-xs mt-1 break-all">{data.user.email}</p>
        </div>
      </header>
      <div className="profile-units">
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
      </div>
      <TimerSettings />
      <button
        className="btn sign-out"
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
