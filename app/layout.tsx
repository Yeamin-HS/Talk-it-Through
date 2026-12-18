import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
import { DoodleBackground } from "@/components/ui/DoodleBackground";
import { MobileDoodles } from "@/components/ui/MobileDoodles";
import { THEME_COLOR, THEME_SCRIPT } from "@/lib/theme";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const bengali = Noto_Sans_Bengali({
  subsets: ["bengali"],
  variable: "--font-bengali",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Let's Talk It Through",
  description: "Helps you understand each other; doesn't decide who is right.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: THEME_COLOR.light, // lib/theme.ts swaps it in dark mode
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: THEME_SCRIPT may add .theme-dark before React loads.
    <html lang="en" className={`${inter.variable} ${bengali.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies a saved dark theme before the first paint (lib/theme.ts). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      {/* Mobile-first (390px); pages add the web layout (1280px) at lg. See components/ui. */}
      <body className="flex min-h-dvh flex-col font-sans text-body text-ink">
        {/* Decorative background on every screen but login (behind everything, no pointer events). */}
        <DoodleBackground />
        <MobileDoodles />
        {children}
      </body>
    </html>
  );
}
