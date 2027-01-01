import type { Metadata } from "next";
import type { ReactNode } from "react";
import SiteAtmosphere from "@/components/SiteAtmosphere";
import UiSoundEffects from "@/components/UiSoundEffects";
import "./globals.css";
import "@/components/FluxLines.css";

export const metadata: Metadata = {
  title: "AdminTrack — Система учёта жалоб",
  description: "Панель управления и учёта жалоб администраторов",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="min-h-screen text-slate-100 antialiased selection:bg-violet-500/40 selection:text-white">
        <SiteAtmosphere />
        <div className="site-content">{children}</div>
        <UiSoundEffects />
      </body>
    </html>
  );
}
