"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import "./globals.css";
import { BrandMark } from "@/components/BrandMark";

// Replaces the root layout when the layout itself fails, so it brings its own <html> (Hebrew, RTL) and styles.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="he" dir="rtl">
      <body>
        <title>משהו השתבש · פליטר</title>
        <main className="auth-page">
          <section className="card auth-card stack">
            <BrandMark />
            <h1>משהו השתבש</h1>
            <p>לא הצלחנו להציג את הדף. נסו שוב בעוד רגע.</p>
            <div className="btn-row">
              <button type="button" className="btn btn-primary" onClick={() => retry()}>
                נסו שוב
              </button>
              <Link href="/" className="btn btn-secondary">
                חזרה לדף הבית
              </Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
