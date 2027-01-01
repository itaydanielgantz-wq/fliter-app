"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Glass } from "@/components/Glass";
import { createClient } from "@/lib/supabase/browser";
import { usernameToEmail } from "@/lib/username";

// One message for a wrong name and for a wrong password: it never says which usernames exist.
const WRONG = "שם המשתמש או הסיסמה לא נכונים.";

function errorMessage(error: { status?: number; code?: string }): string {
  if (error.status === 429 || error.code === "over_request_rate_limit") {
    return "היו יותר מדי ניסיונות. חכו כמה דקות ונסו שוב.";
  }
  if (error.code === "invalid_credentials") return WRONG;
  return "לא הצלחנו להתחבר. בדקו את החיבור לאינטרנט ונסו שוב.";
}

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The browser talks to Supabase Auth itself, so its limit on attempts counts per visitor.
  async function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const username = String(form.get("username") ?? "");
    const password = String(form.get("password") ?? "");
    if (!username.trim() || !password) {
      setError("נא להזין שם משתמש וסיסמה.");
      return;
    }
    // A user whose Google address was already set signs in with that address while Google is off.
    const email = username.includes("@") ? username.trim().toLowerCase() : usernameToEmail(username);
    if (!email) {
      setError(WRONG);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().auth.signInWithPassword({ email, password });
    if (err) {
      setBusy(false);
      setError(errorMessage(err));
      return;
    }
    router.replace("/");
    router.refresh();
  }

  const described = error ? { "aria-invalid": true, "aria-describedby": "login-error" } : {};
  return (
    // method=post: if the page's script has not loaded yet, the password never lands in the address bar.
    <form className="stack" method="post" onSubmit={signIn} noValidate>
      <div className="field">
        <label htmlFor="login-username">שם משתמש</label>
        <input
          id="login-username"
          name="username"
          className="input"
          dir="auto"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          {...described}
        />
      </div>
      <div className="field">
        <label htmlFor="login-password">סיסמה</label>
        <input
          id="login-password"
          name="password"
          className="input"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          maxLength={72}
          required
          {...described}
        />
      </div>
      {error && (
        <p id="login-error" className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Glass kind="action" />
        כניסה
      </button>
    </form>
  );
}
