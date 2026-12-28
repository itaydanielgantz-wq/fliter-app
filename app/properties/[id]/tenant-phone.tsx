"use client";

import { useActionState } from "react";
import { Glass } from "@/components/Glass";
import { saveOwnerPhone, saveTenantPhone, type PhoneState } from "./actions";

type SavePhone = (prev: PhoneState, formData: FormData) => Promise<PhoneState>;

/** A tenant with no usable phone can't open the tenant link, so the card asks for the number right there. */
export function TenantPhone({ tenantId, name, phone }: { tenantId: string; name: string; phone: string }) {
  return (
    <PhoneForm
      id={`tenant-phone-${tenantId}`}
      name={name}
      phone={phone}
      hint="בלי מספר תקין הדייר לא יוכל לפתוח את הקישור שלו."
      save={saveTenantPhone.bind(null, tenantId)}
    />
  );
}

/** An owner with no usable phone can't get the approval message. */
export function OwnerPhone({ ownerId, name, phone }: { ownerId: string; name: string; phone: string }) {
  return (
    <PhoneForm
      id={`owner-phone-${ownerId}`}
      name={name}
      phone={phone}
      hint="בלי מספר תקין אי אפשר לפתוח לבעל הדירה הודעה בוואטסאפ."
      save={saveOwnerPhone.bind(null, ownerId)}
    />
  );
}

function PhoneForm({ id, name, phone, hint, save }: { id: string; name: string; phone: string; hint: string; save: SavePhone }) {
  const [state, action, pending] = useActionState<PhoneState, FormData>(save, { message: null, phone });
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
          {hint}
        </span>
      </div>
      {state.message && (
        <p className="field-error" role="alert">
          {state.message}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          שמירת הטלפון
        </button>
      </div>
    </form>
  );
}
