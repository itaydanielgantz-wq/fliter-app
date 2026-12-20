import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "הדף לא נמצא · פליטר" };

// Hebrew 404 for any unknown address and any notFound() (apartment, fault, draft that doesn't exist).
export default function NotFound() {
  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <p className="brand-mark">פליטר</p>
        <h1>הדף לא נמצא</h1>
        <p>הכתובת לא קיימת, או שהדף הוסר.</p>
        <div className="btn-row">
          <Link href="/" className="btn btn-primary">
            חזרה לדף הבית
          </Link>
        </div>
      </section>
    </main>
  );
}
