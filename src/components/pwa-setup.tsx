"use client";

import { useEffect } from "react";

export function PwaSetup() {
  useEffect(() => {
    if (window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        // Registration can be disabled by browser policy. Normal tracking still works.
      });
    }
  }, []);
  return null;
}
