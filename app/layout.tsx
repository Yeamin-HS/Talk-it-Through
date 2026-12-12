import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";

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
  themeColor: "#faf8f5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${bengali.variable}`}>
      <body className="min-h-dvh font-sans text-base">
        {/* Mobile-first shell (spec §2: design at 390px) */}
        <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-5 py-6">
          {children}
        </div>
      </body>
    </html>
  );
}
