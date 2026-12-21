import type { Metadata, Viewport } from "next";
import { Heebo } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

// Open Sans Hebrew for everything, the font of fliter.co.il, self-hosted from the files Itay sent (21.12.2026,
// Apache 2.0, app/fonts/open-sans-hebrew/LICENSE.txt). Weights: 300, 400, 700, 800.
const openSansHebrew = localFont({
  variable: "--font-open-sans-hebrew",
  display: "swap",
  // No Arial-based "Fallback" face: it would sit before Heebo in the font list and draw the ₪ in Arial.
  adjustFontFallback: false,
  src: [
    { path: "./fonts/open-sans-hebrew/opensanshebrew-light-webfont.woff", weight: "300", style: "normal" },
    { path: "./fonts/open-sans-hebrew/opensanshebrew-regular-webfont.woff", weight: "400", style: "normal" },
    { path: "./fonts/open-sans-hebrew/opensanshebrew-bold-webfont.woff", weight: "700", style: "normal" },
    { path: "./fonts/open-sans-hebrew/opensanshebrew-extrabold-webfont.woff", weight: "800", style: "normal" },
  ],
});

// Heebo stays only as the fallback for characters the Open Sans Hebrew files lack, mainly the shekel sign ₪.
const heebo = Heebo({
  variable: "--font-heebo",
  subsets: ["hebrew", "latin"],
  weight: ["300", "400", "700"], // 300 for the ₪ beside the hero's light number
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "פליטר",
  description: "ניהול הדירות של פליטר",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#162050",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={`${openSansHebrew.variable} ${heebo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
