"use client";

import { useActionState } from "react";
import { CODE_LENGTH } from "@/lib/tenant/code";
import { enterTenantLink, type EntryState } from "./actions";
import { ENTRY_MESSAGES } from "./messages";

const TITLES = { phone: "כניסה לדיירים", create: "בחירת קוד קבוע", code: "הקוד שלכם" } as const;

/**
 * The tenant link's first screens: the phone number, and then the permanent code (chosen on the first entry).
 * They name no apartment and no tenant: the link may have reached someone else.
 */
export function EntryForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<EntryState, FormData>(enterTenantLink.bind(null, token), {
    step: "phone",
    problem: null,
    phone: "",
  });
  const { step, problem, phone } = state;
  const invalid = problem ? true : undefined;
  return (
    <>
      <h1>{TITLES[step]}</h1>
      <form action={action} className="stack" noValidate>
        <input type="hidden" name="step" value={step} />
        {step === "phone" ? (
          <div className="field">
            <label htmlFor="tenant-phone">מספר הטלפון שלכם</label>
            <input
              key={phone}
              id="tenant-phone"
              name="phone"
              className="input ltr"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              maxLength={30}
              defaultValue={phone}
              aria-describedby="tenant-phone-hint"
              aria-invalid={invalid}
            />
            <span id="tenant-phone-hint" className="field-hint">
              המספר שמסרתם לטל ולי. ככה אנחנו יודעים שהקישור הגיע לדייר הנכון.
            </span>
          </div>
        ) : (
          <>
            <input type="hidden" name="phone" value={phone} />
            <CodeField
              key={step}
              name="code"
              label={step === "create" ? "קוד חדש" : "קוד אישי"}
              hint={
                step === "create"
                  ? `${CODE_LENGTH} ספרות שקל לכם לזכור. בכניסות הבאות תקלידו את הטלפון ואז את הקוד הזה.`
                  : "הקוד שבחרתם בכניסה הראשונה. שכחתם? דברו עם טל ולי והם יאפסו אותו."
              }
              isNew={step === "create"}
              invalid={invalid}
              autoFocus
            />
            {step === "create" && <CodeField name="again" label="הקוד שוב" isNew invalid={invalid} />}
          </>
        )}
        {problem && (
          <p className="notice notice-error" role="alert">
            {ENTRY_MESSAGES[problem]}
          </p>
        )}
        <button type="submit" className="btn btn-primary tenant-submit" disabled={pending}>
          {pending ? "בודקים…" : step === "phone" ? "המשך" : step === "create" ? "שמירת הקוד וכניסה" : "כניסה"}
        </button>
        {step !== "phone" && (
          <button type="submit" name="back" value="1" className="btn btn-secondary tenant-submit" disabled={pending}>
            מספר טלפון אחר
          </button>
        )}
      </form>
    </>
  );
}

function CodeField({
  name,
  label,
  hint,
  isNew,
  invalid,
  autoFocus,
}: {
  name: string;
  label: string;
  hint?: string;
  isNew: boolean;
  invalid: true | undefined;
  autoFocus?: boolean;
}) {
  const id = `tenant-${name}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        className="input ltr"
        type="password"
        inputMode="numeric"
        autoComplete={isNew ? "new-password" : "current-password"}
        dir="ltr"
        maxLength={CODE_LENGTH}
        autoFocus={autoFocus}
        aria-describedby={hint ? `${id}-hint` : undefined}
        aria-invalid={invalid}
      />
      {hint && (
        <span id={`${id}-hint`} className="field-hint">
          {hint}
        </span>
      )}
    </div>
  );
}
