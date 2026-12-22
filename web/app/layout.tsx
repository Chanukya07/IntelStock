import type { Metadata, Viewport } from "next";
import { Figtree, Outfit } from "next/font/google";
import "./globals.css";

// Outfit: soft geometric display face for headings and big numbers.
// Figtree: calm, readable text face for everything else.
const display = Outfit({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-display", display: "swap" });
const body = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: "IntelStock: learn the stock market by playing",
  description: "A stock market game for students and beginners. Paper trade 100+ real NSE stocks with practice money (you pick the budget), real market prices (may be delayed by a few minutes), lessons, missions and an AI coach.",
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e3e8ee" }, { media: "(prefers-color-scheme: dark)", color: "#222831" }], width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
