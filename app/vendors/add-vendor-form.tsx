"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useRequiredCheck } from "@/lib/forms/required";
import { addVendor, type VendorFormState } from "./actions";
import { VendorFormFields } from "./vendor-form-fields";

export function AddVendorForm() {
  const [state, action, pending] = useActionState<VendorFormState, FormData>(addVendor, { status: "idle" });
  const required = useRequiredCheck();
  const values = state.status === "error" ? state.values : undefined;
  // A new key after a failed save, so the form keeps what Li typed.
  const key = state.status === "error" ? `err-${JSON.stringify(values)}` : "idle";

  return (
    <section className="card" aria-label="פרטי הספק">
      <form key={key} action={action} onSubmit={required.onSubmit} noValidate aria-label="הוספת ספק">
        <VendorFormFields idPrefix="add-vendor" values={values} />
        {required.message ? (
          <p className="field-error" role="alert">
            {required.message}
          </p>
        ) : (
          state.status === "error" && (
            <p className="field-error" role="alert">
              {state.message}
            </p>
          )
        )}
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            הוספת ספק
          </button>
          <Link className="btn btn-secondary" href="/vendors">
            ביטול
          </Link>
        </div>
      </form>
    </section>
  );
}
