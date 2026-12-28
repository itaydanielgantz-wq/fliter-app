"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Glass } from "@/components/Glass";
import { createClient } from "@/lib/supabase/browser";
import { checkNewPassword, MIN_PASSWORD_LENGTH } from "@/lib/username";

const FIELDS = [
  { name: "current", label: "סיסמה נוכחית", autoComplete: "current-password" },
  { name: "next", label: "סיסמה חדשה", autoComplete: "new-password" },
  { name: "again", label: "הסיסמה החדשה שוב", autoComplete: "new-password" },
] as const;

export function PasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const [current, next, again] = FIELDS.map((f) => String(data.get(f.name) ?? ""));
    setSaved(false);
    const check = checkNewPassword(current, next, again);
    if (!check.ok) return setError(check.message);

    setBusy(true);
    setError(null);
    const auth = createClient().auth;
    // The current password first: an open screen left unattended is not enough to take over the account.
    const { data: me } = await auth.getUser();
    const signIn = me.user?.email ? await auth.signInWithPassword({ email: me.user.email, password: current }) : null;
    if (!signIn || signIn.error) {
      setBusy(false);
      const code = signIn?.error?.code;
      if (signIn?.error?.status === 429) return setError("היו יותר מדי ניסיונות. חכו כמה דקות ונסו שוב.");
      return setError(code === "invalid_credentials" ? "הסיסמה הנוכחית לא נכונה." : "לא הצלחנו לשמור. נסו שוב.");
    }
    // Supabase checks it again on the server (require_current_password), for a request that skips this screen.
    const { error: err } = await auth.updateUser({ password: next, current_password: current });
    if (err) {
      setBusy(false);
      return setError(
        err.code === "weak_password" ? "הסיסמה הזאת חלשה או מוכרת מדי. בחרו סיסמה אחרת." : "לא הצלחנו לשמור. נסו שוב.",
      );
    }
    await auth.signOut({ scope: "others" }); // a phone or computer still signed in with the old password
    setBusy(false);
    form.reset();
    setSaved(true);
  }

  return (
    <form className="card stack" method="post" onSubmit={save} noValidate>
      <Glass />
      {FIELDS.map((f) => (
        <div className="field" key={f.name}>
          <label htmlFor={`password-${f.name}`}>{f.label}</label>
          <input
            id={`password-${f.name}`}
            name={f.name}
            className="input"
            type="password"
            dir="ltr"
            autoComplete={f.autoComplete}
            maxLength={72}
            required
            aria-describedby={f.name === "next" ? "password-hint" : undefined}
          />
          {f.name === "next" ? (
            <span id="password-hint" className="field-hint">
              לפחות {MIN_PASSWORD_LENGTH} תווים.
            </span>
          ) : null}
        </div>
      ))}
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="notice" role="status">
          הסיסמה הוחלפה.
        </p>
      ) : null}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Glass kind="action" />
          שמירת הסיסמה
        </button>
        <Link className="btn btn-secondary" href="/">
          <Glass kind="soft" />
          חזרה
        </Link>
      </div>
    </form>
  );
}
