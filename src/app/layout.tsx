import type { Metadata, Viewport } from "next";
import { PwaSetup } from "@/components/pwa-setup";
import { TimerPreferencesProvider } from "@/components/timer-preferences";
import "@fontsource-variable/inter/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "SocialGym",
  description: "A place to track your lifts.",
  applicationName: "SocialGym",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "SocialGym", statusBarStyle: "default" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#faf8f7" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="antialiased"><TimerPreferencesProvider><PwaSetup />{children}</TimerPreferencesProvider></body></html>;
}
