"use client";

import { useActionState } from "react";
import { checkTenantPhone, type PhoneState } from "./actions";
import { PHONE_MESSAGES } from "./messages";

/** The tenant link's first screen. It names no apartment and no tenant: the link may have reached someone else. */
export function PhoneForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<PhoneState, FormData>(checkTenantPhone.bind(null, token), {
    problem: null,
    phone: "",
  });
  return (
    <form action={action} className="stack" noValidate>
      <div className="field">
        <label htmlFor="tenant-phone">מספר הטלפון שלכם</label>
        <input
          key={state.phone}
          id="tenant-phone"
          name="phone"
          className="input ltr"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          maxLength={30}
          defaultValue={state.phone}
          aria-describedby="tenant-phone-hint"
          aria-invalid={state.problem ? true : undefined}
        />
        <span id="tenant-phone-hint" className="field-hint">
          המספר שמסרתם לטל ולי. ככה אנחנו יודעים שהקישור הגיע לדייר הנכון.
        </span>
      </div>
      {state.problem && (
        <p className="notice notice-error" role="alert">
          {PHONE_MESSAGES[state.problem]}
        </p>
      )}
      <button type="submit" className="btn btn-primary tenant-submit" disabled={pending}>
        {pending ? "בודקים…" : "כניסה"}
      </button>
    </form>
  );
}
