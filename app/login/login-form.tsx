"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/browser";

const CODE_LENGTH = 6; // supabase/config.jsonc auth.email.otp_length

type AuthErrorLike = { status?: number; code?: string } | null;

function sendErrorMessage(error: AuthErrorLike): string {
  if (error?.status === 429 || error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") {
    return "נשלחו יותר מדי בקשות. חכו כמה דקות ונסו שוב.";
  }
  // Also an email that is not Tal's or Li's (shouldCreateUser: false).
  return "לא הצלחנו לשלוח קוד לכתובת הזאת. בדקו את הכתובת ונסו שוב.";
}

function verifyErrorMessage(error: AuthErrorLike): string {
  if (error?.status === 429 || error?.code === "over_request_rate_limit") {
    return "היו יותר מדי ניסיונות. חכו כמה דקות ונסו שוב.";
  }
  return "הקוד לא נכון או שפג תוקפו. נסו שוב או בקשו קוד חדש.";
}

export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = email.trim();
    if (!address || !address.includes("@")) {
      setError("נא להזין כתובת אימייל תקינה.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: false },
    });
    setBusy(false);
    if (err) {
      setError(sendErrorMessage(err));
      return;
    }
    setEmail(address);
    setCode("");
    setStep("code");
  }

  async function verifyCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = code.trim();
    if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(token)) {
      setError(`הקוד הוא ${CODE_LENGTH} ספרות.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().auth.verifyOtp({ email, token, type: "email" });
    if (err) {
      setBusy(false);
      setError(verifyErrorMessage(err));
      return;
    }
    router.replace("/");
    router.refresh();
  }

  if (step === "email") {
    return (
      <form className="stack" onSubmit={sendCode} noValidate>
        <div className="field">
          <label htmlFor="login-email">אימייל</label>
          <input
            id="login-email"
            className="input"
            type="email"
            dir="ltr"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            required
          />
        </div>
        {error && (
          <p id="login-error" className="field-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          שלחו לי קוד
        </button>
      </form>
    );
  }

  return (
    <form className="stack" onSubmit={verifyCode} noValidate>
      <p>
        שלחנו קוד של {CODE_LENGTH} ספרות לכתובת <span className="ltr">{email}</span>.
      </p>
      <div className="field">
        <label htmlFor="login-code">קוד</label>
        <input
          id="login-code"
          className="input"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
          autoFocus
          required
        />
      </div>
      {error && (
        <p id="login-error" className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          כניסה
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setStep("email");
            setError(null);
          }}
        >
          שינוי כתובת
        </button>
      </div>
    </form>
  );
}
