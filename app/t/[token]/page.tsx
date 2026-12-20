import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "פליטר",
};

// Public tenant link. Placeholder only: Task 8 builds it (address, opening a fault, "התקלות שלי").
export default function TenantPage() {
  return (
    <main className="auth-page">
      <section className="card auth-card">
        <p className="brand-mark">פליטר</p>
        <h1>פתיחת תקלה</h1>
      </section>
    </main>
  );
}
