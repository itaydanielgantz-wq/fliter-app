import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Glass } from "@/components/Glass";
import { signOut } from "@/lib/auth-actions";
import { createClient } from "@/lib/supabase/server";
import { BrandMark } from "@/components/BrandMark";

export const metadata: Metadata = {
  title: "אין לך גישה · פליטר",
};

// Signed in, but not Tal or Li (not in app_users). Signed-out visitors are sent to /login by the proxy.
export default async function NoAccessPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");

  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <Glass />
        <BrandMark />
        <h1>אין לך גישה</h1>
        <p>החשבון הזה לא מורשה להיכנס למערכת. אם זו טעות, פנו לטל או ללי.</p>
        <form action={signOut}>
          <button type="submit" className="btn btn-secondary">
            <Glass kind="soft" />
            יציאה
          </button>
        </form>
      </section>
    </main>
  );
}
