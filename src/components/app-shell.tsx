"use client";

import { useState } from "react";
import { BrandMark } from "./brand-mark";
import { usePathname } from "next/navigation";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { useTraining } from "./training-provider";
import { RestCountdown } from "./workout-timers";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data, navigate, error, setError, busy, flushDraft } = useTraining();
  const [menu, setMenu] = useState(false);
  const nav = [
    { href: "/plan", label: "Plan", icon: "plan" },
    { href: "/workout", label: "Workout", icon: "train" },
    { href: "/history", label: "History", icon: "history" },
    { href: "/profile", label: "Profile", icon: "user" },
  ] as const;
  const buttons = nav.map((n) => (
    <button
      key={n.href}
      className={pathname.startsWith(n.href) ? "current" : ""}
      aria-current={pathname.startsWith(n.href) ? "page" : undefined}
      onClick={() => void navigate(n.href)}
    >
      <Icon name={n.icon} />
      {n.label}
    </button>
  ));
  return (
    <>
      <header className="app-topbar">
        <button className="brand" onClick={() => void navigate("/workout")}>
          <BrandMark />
          GymTracker
        </button>
        <nav className="desktop-nav" aria-label="Main navigation">
          {buttons}
        </nav>
        <div className="top-tools">
          <button
            className="icon-btn"
            aria-label="Menu"
            onClick={() => setMenu(true)}
          >
            <Icon name="menu" />
          </button>
        </div>
      </header>
      {data.restTimer && (
        <div className="rest-dock">
          <RestCountdown key={data.restTimer.id} flush={flushDraft} />
        </div>
      )}
      <main className="app-content">
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              className="icon-btn"
              onClick={() => setError("")}
              aria-label="Dismiss error"
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {children}
      </main>
      <nav className="mobile-nav" aria-label="Main navigation">
        {buttons}
      </nav>
      {busy && (
        <div className="save-status" role="status">
          Saving…
        </div>
      )}
      {menu && (
        <Modal
          title={
            <span className="menu-brand">
              <BrandMark />
              GymTracker<span className="sr-only"> menu</span>
            </span>
          }
          className="app-menu"
          onClose={() => setMenu(false)}
        >
          <div className="track-band menu-intro">
            <span>Navigation</span>
            <h3>Menu</h3>
          </div>
          <nav aria-label="Menu navigation">
            {nav.map((n) => (
              <button
                className={`menu-link ${pathname.startsWith(n.href) ? "current" : ""}`}
                aria-current={pathname.startsWith(n.href) ? "page" : undefined}
                key={n.href}
                onClick={() => {
                  setMenu(false);
                  void navigate(n.href);
                }}
              >
                <Icon name={n.icon} />
                <span>{n.label}</span>
                <Icon name="arrow" />
              </button>
            ))}
          </nav>
        </Modal>
      )}
    </>
  );
}
