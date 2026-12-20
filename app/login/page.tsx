import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "כניסה · פליטר",
};

// Shell only. Task 2 builds the real sign-in (email code for Tal and Li).
export default function LoginPage() {
  return (
    <main className="auth-page">
      <section className="card auth-card">
        <p className="brand-mark">פליטר</p>
        <h1>כניסה</h1>
      </section>
    </main>
  );
}
