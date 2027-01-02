"use client";

import { useState } from "react";
import { Glass } from "@/components/Glass";
import { createClient } from "@/lib/supabase/browser";

/** "כניסה עם גוגל": leaves for Google and comes back to /auth/callback. */
export function GoogleButton() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        // A phone or computer often holds several Google accounts, and only one of them is allowed in.
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setBusy(false);
      setFailed(true);
    }
  }

  return (
    <div className="stack">
      {failed && (
        <p className="notice notice-error" role="alert">
          לא הצלחנו להתחבר עם גוגל. נסו שוב.
        </p>
      )}
      <button type="button" className="btn btn-primary" onClick={signIn} disabled={busy}>
        <Glass kind="action" />
        כניסה עם גוגל
      </button>
    </div>
  );
}
