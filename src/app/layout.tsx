import type { Metadata, Viewport } from "next";
import { PwaSetup } from "@/components/pwa-setup";
import { TimerPreferencesProvider } from "@/components/timer-preferences";
import "@fontsource-variable/inter/wght.css";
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

export const viewport: Viewport = { themeColor: "#f7f9fc" };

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
