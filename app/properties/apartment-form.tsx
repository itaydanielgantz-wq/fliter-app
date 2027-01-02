"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { Glass } from "@/components/Glass";
import { DateInput } from "@/components/DateInput";
import { GUARANTEE_KINDS, GUARANTEE_LABELS } from "@/lib/ai/schemas";
import { useRequiredCheck } from "@/lib/forms/required";
import { todayInIsrael } from "@/lib/leases/reminders";
import { NEW_OWNER, type ApartmentFormValues, type GuaranteeRow } from "@/lib/properties/form";
import { saveApartment, type ApartmentFormState } from "./apartment-actions";

type OwnerOption = { id: string; name: string; phone: string | null };

/** One form for "עריכת דירה" and "דירה חדשה". */
export function ApartmentForm({
  propertyId,
  initial,
  owners,
  rented,
  backHref,
}: {
  propertyId: string | null;
  initial: ApartmentFormValues;
  owners: OwnerOption[];
  rented: boolean;
  backHref: string;
}) {
  const uid = useId();
  const [state, action, pending] = useActionState<ApartmentFormState, FormData>(saveApartment, { status: "idle" });
  const required = useRequiredCheck();
  const values = state.status === "error" ? state.values : initial;
  // React empties a form after its action runs: a new key after an error keeps what was typed.
  const key = state.status === "error" ? JSON.stringify(state.values) : "initial";
  // What the form showed when it opened. The page refreshes itself while the form is open, so this must not follow it.
  const [loaded] = useState(() => JSON.stringify(initial));
  const [today] = useState(() => todayInIsrael());
  const [ownerId, setOwnerId] = useState(initial.ownerId);
  const [guarantees, setGuarantees] = useState<GuaranteeRow[]>(() => (initial.guarantees ? JSON.parse(initial.guarantees) : []));
  const setGuarantee = (i: number, change: Partial<GuaranteeRow>) =>
    setGuarantees((rows) => rows.map((r, j) => (j === i ? { ...r, ...change } : r)));

  const text = (name: keyof ApartmentFormValues, label: string, more: React.ComponentProps<"input"> & { hint?: string; missing?: string } = {}) => {
    const { hint, missing, ...input } = more;
    const id = `${uid}-${name}`;
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          name={name}
          className="input"
          defaultValue={values[name]}
          maxLength={120}
          {...(missing ? { required: true, "data-required-message": missing } : {})}
          {...(hint ? { "aria-describedby": `${id}-hint` } : {})}
          {...input}
        />
        {hint ? (
          <span id={`${id}-hint`} className="field-hint">
            {hint}
          </span>
        ) : null}
      </div>
    );
  };
  const date = (name: keyof ApartmentFormValues, label: string, more: { max?: string; hint?: string } = {}) => {
    const id = `${uid}-${name}`;
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <DateInput
          id={id}
          name={name}
          defaultValue={values[name]}
          max={more.max}
          describedBy={more.hint ? `${id}-hint` : undefined}
        />
        {more.hint ? (
          <span id={`${id}-hint`} className="field-hint">
            {more.hint}
          </span>
        ) : null}
      </div>
    );
  };
  const phone = { type: "tel", inputMode: "tel", dir: "ltr", className: "input ltr" } as const;
  const message = required.message ?? (state.status === "error" ? state.message : null);

  return (
    <form key={key} action={action} onSubmit={required.onSubmit} noValidate className="stack">
      {propertyId ? <input type="hidden" name="propertyId" value={propertyId} /> : null}
      <input type="hidden" name="loaded" value={loaded} />

      <section className="card stack" aria-labelledby={`${uid}-place`}>
        <Glass />
        <h2 id={`${uid}-place`} className="card-title">
          הדירה
        </h2>
        <div className="grid-2">
          {text("address", "רחוב ומספר בית", { missing: "כתבו את הכתובת." })}
          {text("city", "עיר", { missing: "כתבו את העיר." })}
          {text("unit", "מספר דירה")}
          {text("rent", rented ? "שכר דירה (₪ לחודש)" : "מחיר מבוקש (₪ לחודש)", {
            inputMode: "decimal",
            hint: rented ? "שכר הדירה בחוזה הפעיל." : "הדירה פנויה. שכר הדירה ייכנס מהחוזה.",
          })}
          {rented
            ? null
            : date("vacantSince", "פנויה מאז", { max: today, hint: "לפי זה לוח הבקרה מראה כמה זמן הדירה ריקה." })}
        </div>
      </section>

      <section className="card stack" aria-labelledby={`${uid}-owner`}>
        <Glass />
        <h2 id={`${uid}-owner`} className="card-title">
          בעל הדירה והתנאים
        </h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor={`${uid}-ownerId`}>בעל הדירה</label>
            <select id={`${uid}-ownerId`} name="ownerId" className="select" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              <option value="">לא ידוע</option>
              <option value={NEW_OWNER}>בעל דירה חדש</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.phone ? ` · ${o.phone}` : ""}
                </option>
              ))}
            </select>
          </div>
          {ownerId === NEW_OWNER ? (
            <>
              {text("ownerName", "שם בעל הדירה", { missing: "כתבו את שם בעל הדירה." })}
              {text("ownerPhone", "טלפון בעל הדירה", phone)}
            </>
          ) : null}
          {text("approvalLimit", "סף אישור (₪)", {
            inputMode: "decimal",
            hint: "תיקון יקר מזה מחכה לאישור בעל הדירה. אם משאירים ריק: 500 ₪.",
          })}
          {text("managementPercent", "דמי ניהול: עמלה (% משכר הדירה)", {
            inputMode: "decimal",
            hint: "ממלאים אחוז או מחיר קבוע, לא את שניהם. רק טל ולי רואים.",
          })}
          {text("managementFee", "דמי ניהול: מחיר קבוע (₪ לחודש)", { inputMode: "decimal", hint: "אם לא ידוע, משאירים את שניהם ריקים." })}
        </div>
      </section>

      {rented ? (
        <section className="card stack" aria-labelledby={`${uid}-guarantees`}>
          <Glass />
          <h2 id={`${uid}-guarantees`} className="card-title">
            בטוחות
          </h2>
          <input type="hidden" name="guarantees" value={JSON.stringify(guarantees)} />
          {guarantees.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              אין בטוחות בחוזה.
            </p>
          ) : null}
          {guarantees.map((g, i) => {
            const id = `${uid}-guarantee-${i}`;
            return (
              <fieldset key={i} className="guarantee-row">
                <legend>בטוחה {i + 1}</legend>
                <div className="field">
                  <label htmlFor={`${id}-kind`}>סוג</label>
                  <select id={`${id}-kind`} className="select" value={g.kind} onChange={(e) => setGuarantee(i, { kind: e.target.value })}>
                    <option value="">בחרו סוג</option>
                    {GUARANTEE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {GUARANTEE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`${id}-amount`}>סכום (₪)</label>
                  <input
                    id={`${id}-amount`}
                    className="input"
                    inputMode="decimal"
                    maxLength={20}
                    value={g.amount}
                    onChange={(e) => setGuarantee(i, { amount: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${id}-notes`}>הערות</label>
                  <input
                    id={`${id}-notes`}
                    className="input"
                    maxLength={300}
                    value={g.notes}
                    onChange={(e) => setGuarantee(i, { notes: e.target.value })}
                  />
                </div>
                <button type="button" className="btn btn-danger" onClick={() => setGuarantees((rows) => rows.filter((_, j) => j !== i))}>
                  הסרת בטוחה
                </button>
              </fieldset>
            );
          })}
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setGuarantees((rows) => [...rows, { id: null, kind: "", amount: "", notes: "" }])}
            >
              <Glass kind="soft" />
              הוספת בטוחה
            </button>
          </div>
        </section>
      ) : null}

      <section className="card stack" aria-labelledby={`${uid}-bedek`}>
        <Glass />
        <h2 id={`${uid}-bedek`} className="card-title">
          תקופת בדק
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          רק אם הבניין חדש ועדיין באחריות הקבלן. בתקלה בדירה כזו המערכת תזכיר לפנות קודם לקבלן.
        </p>
        <div className="grid-2">
          {date("bedekStart", "מתאריך")}
          {date("bedekEnd", "עד תאריך")}
          {text("bedekContractorName", "שם הקבלן")}
          {text("bedekContractorPhone", "טלפון הקבלן", phone)}
        </div>
      </section>

      {message ? (
        <p className="notice notice-error" role="alert">
          {message}
        </p>
      ) : null}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          {propertyId ? "שמירת השינויים" : "הוספת הדירה"}
        </button>
        <Link className="btn btn-secondary" href={backHref}>
          <Glass kind="soft" />
          ביטול
        </Link>
      </div>
    </form>
  );
}
