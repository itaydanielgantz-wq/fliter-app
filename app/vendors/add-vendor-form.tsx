"use client";

import { useActionState } from "react";
import { useRequiredCheck } from "@/lib/forms/required";
import { addVendor, type VendorFormState } from "./actions";
import { VendorFormFields } from "./vendor-form-fields";

export function AddVendorForm() {
  const [state, action, pending] = useActionState<VendorFormState, FormData>(addVendor, { status: "idle" });
  const required = useRequiredCheck();
  const values = state.status === "error" ? state.values : undefined;
  // A new key after each result: a saved form starts empty, a failed one keeps what Li typed.
  const key = state.status === "ok" ? `ok-${state.savedAt}` : state.status === "error" ? `err-${JSON.stringify(values)}` : "idle";

  return (
    <section className="card" aria-labelledby="add-vendor-title">
      <h2 id="add-vendor-title" className="card-title">
        הוספת ספק
      </h2>
      <form key={key} action={action} onSubmit={required.onSubmit} noValidate aria-labelledby="add-vendor-title">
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
        {state.status === "ok" && (
          <p className="muted" role="status">
            הספק נשמר.
          </p>
        )}
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            הוספת ספק
          </button>
        </div>
      </form>
    </section>
  );
}
