import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SocialGym",
  description: "A place to track your lifts.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="antialiased">{children}</body></html>;
}
