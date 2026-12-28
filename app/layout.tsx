import type { Metadata, Viewport } from "next";
import { Heebo } from "next/font/google";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { THEME_COLOR, THEME_COOKIE, themeFrom } from "@/lib/theme/theme";
import "./globals.css";
import "./glass.css";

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
  // "Add to home screen": opens full screen with the Fliter icon, no app store. The tenant link opts out.
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "פליטר", statusBarStyle: "default" },
  icons: { icon: "/favicon.ico", apple: "/brand/apple-touch-icon.png" },
};

export async function generateViewport(): Promise<Viewport> {
  const theme = themeFrom((await cookies()).get(THEME_COOKIE)?.value);
  return { width: "device-width", initialScale: 1, themeColor: THEME_COLOR[theme] };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = themeFrom((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="he" dir="rtl" data-theme={theme} className={`${openSansHebrew.variable} ${heebo.variable}`}>
      <body>
        {/* Real elements, not ::before / ::after: the glass draws what is behind it, and it cannot see those. */}
        <div className="room" aria-hidden="true" />
        <div className="room-veil" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
