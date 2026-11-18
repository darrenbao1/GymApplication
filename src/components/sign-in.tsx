"use client";

import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { Brand } from "./brand";
import { Icon } from "./icon";
import { DEFAULT_PROFILE, SettingsPanel } from "./settings-panel";

export function SignIn({ configured, oauthError }: { configured: boolean; oauthError: boolean }) {
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(oauthError ? "Sign-in did not finish. Please try again." : "");
  async function signIn() {
    setBusy(true); setError("");
    document.cookie = `socialgym_setup=${encodeURIComponent(JSON.stringify(profile))}; Path=/; Max-Age=600; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    try {
      const result = await authClient.signIn.social({ provider: "google", callbackURL: "/workout", errorCallbackURL: "/sign-in?error=oauth" });
      if (result.error) { setError("Could not sign in. Please try again."); setBusy(false); }
    } catch { setError("Could not connect. Please try again."); setBusy(false); }
  }
  return <div className="login-shell"><header className="flex items-center justify-between"><Brand /><Link className="icon-btn" href="/" aria-label="Back"><Icon name="back" /></Link></header>
    <main className="login-center"><div className="login-logo"><Icon name="train" /></div><h1>SocialGym</h1><p className="muted text-center mt-2 text-sm">Simple strength tracking</p>
      <button className="btn google-btn full" disabled={!configured || busy} onClick={signIn}><span className="google-g" aria-hidden="true">G</span>{busy ? "Opening Google…" : "Continue with Google"}</button>
      {!configured && <p className="notice">Google sign-in is not set up yet. Add the Google client ID and secret to the app environment.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="setup-heading">Your setup</div><SettingsPanel value={profile} onChange={setProfile} disabled={busy} />
      <p className="hint text-center mt-5"><Icon name="lock" /> Your settings are saved after sign-in.</p>
    </main>
  </div>;
}
