"use client";

import { useActionState, useId } from "react";
import { Glass } from "@/components/Glass";
import { saveYearTarget, type YearTargetFormState } from "./actions";

export function YearTargetForm({ initial, year }: { initial: string; year: number }) {
  const uid = useId();
  const [state, action, pending] = useActionState<YearTargetFormState, FormData>(saveYearTarget, { status: "idle" });
  const value = state.status === "error" ? state.value : initial;
  return (
    <form key={value} id="year" action={action} noValidate className="card stack" aria-labelledby={`${uid}-title`}>
      <Glass />
      <h2 id={`${uid}-title`} className="card-title">
        יעד שנתי {year}
      </h2>
      <div className="field">
        <label htmlFor={`${uid}-rent`}>יעד הכנסה לשנה (₪)</label>
        <input
          id={`${uid}-rent`}
          name="yearRent"
          className="input"
          inputMode="decimal"
          maxLength={20}
          defaultValue={value}
          aria-describedby={`${uid}-hint`}
        />
        <span id={`${uid}-hint`} className="field-hint">
          הביצוע הוא שכר הדירה הצפוי של כל חודשי השנה עד היום. היעד מופיע תמיד בכרטיס ההכנסות.
        </span>
      </div>
      {state.status === "error" ? (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          שמירת יעד שנתי
        </button>
      </div>
    </form>
  );
}
