import type { Metadata, Viewport } from "next";
import { PwaSetup } from "@/components/pwa-setup";
import { TimerPreferencesProvider } from "@/components/timer-preferences";
import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource/space-mono/latin-700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "GymTracker",
  description: "A place to track your lifts.",
  applicationName: "GymTracker",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "GymTracker",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/gt-blue.svg",
    apple: "/icons/gt-blue-apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#f4f6ff" };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <TimerPreferencesProvider>
          <PwaSetup>{children}</PwaSetup>
        </TimerPreferencesProvider>
      </body>
    </html>
  );
}
