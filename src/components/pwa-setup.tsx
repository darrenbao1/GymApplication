"use client";

import { createContext, useContext, useEffect, useState } from "react";

const PwaInstalled = createContext<boolean | null>(null);

export function usePwaInstalled() {
  return useContext(PwaInstalled);
}

export function PwaSetup({ children }: { children: React.ReactNode }) {
  const [installed, setInstalled] = useState<boolean | null>(null);
  useEffect(() => {
    const displayMode = matchMedia("(display-mode: standalone)");
    // Keep a confirmed installation across route changes and display-mode changes
    // for this window. A browser reload checks the actual mode again.
    const updateDisplayMode = () =>
      setInstalled(
        (previous) =>
          previous === true ||
          displayMode.matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone ===
            true,
      );
    const frame = requestAnimationFrame(updateDisplayMode);
    const appInstalled = () => setInstalled(true);
    displayMode.addEventListener("change", updateDisplayMode);
    window.addEventListener("appinstalled", appInstalled);
    if (window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Registration can be disabled by browser policy. Normal tracking still works.
        });
    }
    return () => {
      cancelAnimationFrame(frame);
      displayMode.removeEventListener("change", updateDisplayMode);
      window.removeEventListener("appinstalled", appInstalled);
    };
  }, []);
  return (
    <PwaInstalled.Provider value={installed}>{children}</PwaInstalled.Provider>
  );
}
