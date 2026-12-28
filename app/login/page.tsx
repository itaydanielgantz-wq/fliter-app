import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Glass } from "@/components/Glass";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";
import { BrandMark } from "@/components/BrandMark";

export const metadata: Metadata = {
  title: "כניסה · פליטר",
};

// Tal and Li sign in with a username and password (Itay, 22.12.2026). No sign-up: scripts/set-user.ts creates users.
export default async function LoginPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) redirect("/");

  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <Glass />
        <BrandMark />
        <h1>כניסה</h1>
        <LoginForm />
      </section>
    </main>
  );
}
