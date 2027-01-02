import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Glass } from "@/components/Glass";
import { createClient } from "@/lib/supabase/server";
import { googleSignInOn } from "@/lib/google-sign-in";
import { GoogleButton } from "./google-button";
import { LoginForm } from "./login-form";
import { BrandMark } from "@/components/BrandMark";

export const metadata: Metadata = {
  title: "כניסה · פליטר",
};

// Why Google sent the visitor back without a session (app/auth/callback/route.ts).
const PROBLEMS: Record<string, string> = {
  "not-allowed": "לחשבון הגוגל הזה אין גישה לפליטר. נסו שוב ובחרו את החשבון שמסרתם לנו.",
  failed: "לא הצלחנו להתחבר עם גוגל. נסו שוב.",
};

// The staff sign in with Google once it is turned on in Supabase (lib/google-sign-in.ts), and with a username and
// password until then. No sign-up either way: scripts/set-user.ts creates users and sets their Google address.
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) redirect("/");
  const { problem } = await searchParams;
  const problemText = typeof problem === "string" && Object.hasOwn(PROBLEMS, problem) ? PROBLEMS[problem] : null;

  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <Glass />
        <BrandMark />
        <h1>כניסה</h1>
        {problemText && (
          <p className="notice notice-error" role="alert">
            {problemText}
          </p>
        )}
        {(await googleSignInOn()) ? <GoogleButton /> : <LoginForm />}
      </section>
    </main>
  );
}
