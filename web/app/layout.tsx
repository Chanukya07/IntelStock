import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "IntelStock: learn the stock market by playing",
  description: "A stock market game for students and beginners. Paper trade real NSE stocks with ₹10 lakh of practice money, real market prices (may be delayed by a few minutes), lessons, missions and an AI coach.",
};
export const viewport: Viewport = { themeColor: "#0b1020", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
