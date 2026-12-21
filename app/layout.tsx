import type { Metadata, Viewport } from "next";
import { Assistant, Open_Sans } from "next/font/google";
import "./globals.css";

// Fliter's own fonts (fliter.co.il): Assistant for text, Open Sans (Hebrew) for headings.
const assistant = Assistant({
  variable: "--font-assistant",
  subsets: ["hebrew", "latin"],
  display: "swap",
});
const openSans = Open_Sans({
  variable: "--font-open-sans",
  subsets: ["hebrew", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "פליטר",
  description: "ניהול הדירות של פליטר",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0E3B2C",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={`${assistant.variable} ${openSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
