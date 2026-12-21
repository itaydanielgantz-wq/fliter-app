import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";

export const metadata: Metadata = { title: "הדף לא נמצא · פליטר" };

// Hebrew 404 for any unknown address and any notFound() (apartment, fault, draft that doesn't exist).
export default function NotFound() {
  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <BrandMark />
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
