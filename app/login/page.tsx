import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "כניסה · פליטר",
};

// Tal and Li sign in with a 6-digit code sent to their email. No passwords, no new accounts.
export default async function LoginPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) redirect("/");

  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <p className="brand-mark">פליטר</p>
        <h1>כניסה</h1>
        <LoginForm />
      </section>
    </main>
  );
}
