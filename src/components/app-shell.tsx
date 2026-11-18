"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { useTraining } from "./training-provider";
import { RestCountdown } from "./workout-timers";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data, navigate, error, setError, busy, flushDraft } = useTraining();
  const [menu, setMenu] = useState(false);
  const nav = [{ href: "/plan", label: "Plan", icon: "plan" }, { href: "/workout", label: "Workout", icon: "train" }, { href: "/history", label: "History", icon: "history" }, { href: "/profile", label: "Profile", icon: "user" }] as const;
  const active = nav.find(n => pathname.startsWith(n.href))?.label || "Plan";
  const buttons = nav.map(n => <button key={n.href} className={pathname.startsWith(n.href) ? "current" : ""} aria-current={pathname.startsWith(n.href) ? "page" : undefined} onClick={() => void navigate(n.href)}><Icon name={n.icon} />{n.label}</button>);
  return <><header className="app-topbar"><button className="brand" onClick={() => void navigate("/workout")}><span className="brand-mark" aria-hidden="true">S</span>SocialGym</button><span className="crumb">/ {active}</span><nav className="desktop-nav" aria-label="Main navigation">{buttons}</nav><div className="top-tools"><button className="icon-btn" aria-label="Menu" onClick={() => setMenu(true)}><Icon name="menu" /></button><button className="icon-btn black" aria-label="Profile" onClick={() => void navigate("/profile")}><Icon name="user" /></button></div></header>
    {data.restTimer && <div className="rest-dock"><RestCountdown key={data.restTimer.id} flush={flushDraft} /></div>}
    <main className="app-content">{error && <div className="error-banner" role="alert"><span>{error}</span><button className="icon-btn" onClick={() => setError("")} aria-label="Dismiss error"><Icon name="close" /></button></div>}{children}</main>
    <nav className="mobile-nav" aria-label="Main navigation">{buttons}</nav>
    {busy && <div className="save-status" role="status">Saving…</div>}
    {menu && <Modal title="Menu" onClose={() => setMenu(false)}><div className="grid gap-3">{nav.map(n => <button className="btn" key={n.href} onClick={() => { setMenu(false); void navigate(n.href); }}><Icon name={n.icon} />{n.label}</button>)}</div></Modal>}
  </>;
}
