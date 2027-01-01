"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { Glass } from "@/components/Glass";
import { TARGET_LINES, type TargetFormValues } from "@/lib/dashboard/target";
import { saveTarget, type TargetFormState } from "./actions";

export function TargetForm({ initial }: { initial: TargetFormValues }) {
  const uid = useId();
  const [state, action, pending] = useActionState<TargetFormState, FormData>(saveTarget, { status: "idle" });
  const values = state.status === "error" ? state.values : initial;
  // React empties a form after its action runs: a new key after an error keeps what was typed.
  const key = state.status === "error" ? JSON.stringify(state.values) : "initial";
  return (
    <form key={key} action={action} noValidate className="card stack">
      <Glass />
      <h2 className="card-title">יעד חודשי</h2>
      <p className="muted" style={{ margin: 0 }}>
        שורה ריקה: בלי יעד.
      </p>
      {TARGET_LINES.map((l) => (
        <div className="field" key={l.key}>
          <label htmlFor={`${uid}-${l.key}`}>{l.label} (₪ לחודש)</label>
          <input
            id={`${uid}-${l.key}`}
            name={l.key}
            className="input"
            inputMode="decimal"
            maxLength={20}
            defaultValue={values[l.key]}
            aria-describedby={`${uid}-${l.key}-hint`}
          />
          <span id={`${uid}-${l.key}-hint`} className="field-hint">
            הביצוע מחושב {l.hint}.
          </span>
        </div>
      ))}
      {state.status === "error" ? (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          שמירת היעד
        </button>
        <Link className="btn btn-secondary" href="/">
          <Glass kind="soft" />
          ביטול
        </Link>
      </div>
    </form>
  );
}
