"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";
import { Glass } from "@/components/Glass";
import { BrandMark } from "@/components/BrandMark";

// Hebrew fallback for an unexpected error in any page under the root layout.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Only the digest (Server Component errors) or the error's type: never page data.
    const digest = error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest) : "";
    console.error(`[error-page] ${error instanceof Error ? error.name : typeof error}${digest ? ` digest=${digest}` : ""}`);
  }, [error]);

  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <Glass />
        <BrandMark />
        <h1>משהו השתבש</h1>
        <p>לא הצלחנו להציג את הדף. נסו שוב בעוד רגע.</p>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            <Glass kind="action" />
            נסו שוב
          </button>
          <Link href="/" className="btn btn-secondary">
            <Glass kind="soft" />
            חזרה לדף הבית
          </Link>
        </div>
      </section>
    </main>
  );
}
