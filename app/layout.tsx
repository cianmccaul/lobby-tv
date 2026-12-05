import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lobby: the waiting-room TV you run from your phone",
  description: "A slideshow for a waiting-room TV, controlled from your phone, that keeps running offline, with background radio. Demo: Brightside Dental (fictional).",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFF6EC" },
    { media: "(prefers-color-scheme: dark)", color: "#1E0F22" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IE">
      <body>{children}</body>
    </html>
  );
}
