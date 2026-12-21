import type { Metadata, Viewport } from "next";
import { Heebo } from "next/font/google";
import "./globals.css";

// Heebo for everything (400/500/600/700), the Hebrew match for DoorLoop's geometric, friendly feel.
const heebo = Heebo({
  variable: "--font-heebo",
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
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
    <html lang="he" dir="rtl" className={heebo.variable}>
      <body>{children}</body>
    </html>
  );
}
