"use client";

import { useActionState } from "react";
import { saveTenantPhone, type TenantPhoneState } from "./actions";

/** A tenant with no usable phone can't open the tenant link, so the card asks for the number right there. */
export function TenantPhone({ tenantId, name, phone }: { tenantId: string; name: string; phone: string }) {
  const [state, action, pending] = useActionState<TenantPhoneState, FormData>(saveTenantPhone.bind(null, tenantId), {
    message: null,
    phone,
  });
  const id = `tenant-phone-${tenantId}`;
  return (
    <form action={action} className="stack" noValidate style={{ marginBlock: "var(--space-2)" }}>
      <div className="field">
        <label htmlFor={id}>טלפון של {name}</label>
        <input
          key={state.phone}
          id={id}
          name="phone"
          className="input ltr"
          type="tel"
          inputMode="tel"
          dir="ltr"
          maxLength={30}
          defaultValue={state.phone}
          aria-describedby={`${id}-hint`}
        />
        <span id={`${id}-hint`} className="field-hint">
          בלי מספר תקין הדייר לא יוכל לפתוח את הקישור שלו.
        </span>
      </div>
      {state.message && (
        <p className="field-error" role="alert">
          {state.message}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          שמירת הטלפון
        </button>
      </div>
    </form>
  );
}
