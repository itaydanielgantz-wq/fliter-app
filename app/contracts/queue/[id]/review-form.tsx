"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { DateInput } from "@/components/DateInput";
import { Glass } from "@/components/Glass";
import { approveContract, cancelDraft, discardDraft, type ApproveState } from "@/app/contracts/new/actions";
import { GUARANTEE_KINDS, GUARANTEE_LABELS, type ContractFields } from "@/lib/ai/schemas";
import { mentionsAddress, sameTenants, type ContractApartment } from "@/lib/contracts/apartment";
import { israeliDate } from "@/lib/contracts/saved-facts";
import { noticePeriodText } from "@/lib/leases/option-notice";
import { ApartmentSelect } from "@/components/ApartmentSelect";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LeaveGuard } from "@/components/LeaveGuard";

type ScalarKey =
  | "address"
  | "city"
  | "unit"
  | "ownerName"
  | "ownerPhone"
  | "startDate"
  | "endDate"
  | "rent"
  | "optionMonths"
  | "optionNoticeDate"
  | "bedekStart"
  | "bedekEnd"
  | "bedekContractorName"
  | "bedekContractorPhone";

type Field = { key: ScalarKey; label: string; type: "text" | "day" | "number"; ltr?: boolean };

const FIELDS: Field[] = [
  { key: "address", label: "כתובת", type: "text" },
  { key: "city", label: "עיר", type: "text" },
  { key: "unit", label: "מספר דירה", type: "text" },
  { key: "ownerName", label: "שם המשכיר", type: "text" },
  { key: "ownerPhone", label: "טלפון המשכיר", type: "text", ltr: true },
  { key: "startDate", label: "תחילת השכירות", type: "day" },
  { key: "endDate", label: "סוף השכירות", type: "day" },
  { key: "rent", label: "שכר דירה חודשי", type: "number" },
  { key: "optionMonths", label: "אופציה (חודשים)", type: "number" },
  { key: "optionNoticeDate", label: "מועד אחרון להודעה על אופציה", type: "day" },
];

// The builder's warranty. Most contracts don't have one, so its empty fields are not marked as missing.
const BEDEK_FIELDS: Field[] = [
  { key: "bedekStart", label: "תחילת הבדק", type: "day" },
  { key: "bedekEnd", label: "סוף הבדק", type: "day" },
  { key: "bedekContractorName", label: "שם הקבלן", type: "text" },
  { key: "bedekContractorPhone", label: "טלפון הקבלן", type: "text", ltr: true },
];
const BEDEK_KEYS = BEDEK_FIELDS.map((f) => f.key);

// Known from the apartment's card, so not asked again when the contract goes into an existing apartment.
const ADDRESS_KEYS: ScalarKey[] = ["address", "city", "unit"];
const OWNER_KEYS: ScalarKey[] = ["ownerName", "ownerPhone"];

type TenantRow = { name: string; phone: string };
type GuaranteeRow = { kind: string; amount: string; notes: string };

/** What is saved now, as shown beside the field it would change. */
function savedValues(a: ContractApartment | null): Partial<Record<ScalarKey, string>> {
  if (!a) return {};
  const date = (v: string | null | undefined) => (v ? israeliDate(v) : "");
  return {
    ...(a.hasContract && a.lease
      ? {
          startDate: date(a.lease.startDate),
          endDate: date(a.lease.endDate),
          rent: a.lease.rent === null ? "" : `${a.lease.rent.toLocaleString("he-IL")} ₪`,
          optionMonths: str(a.lease.optionMonths),
          optionNoticeDate: date(a.lease.optionNoticeDate),
        }
      : null),
    bedekStart: date(a.bedek.start),
    bedekEnd: date(a.bedek.end),
    bedekContractorName: str(a.bedek.contractorName),
    bedekContractorPhone: str(a.bedek.contractorPhone),
  };
}

/** The same words for "ביטול" and for moving to another screen before saving. */
const CANCEL_WORDS = {
  title: "לבטל את החוזה הזה?",
  text: "הקובץ שהועלה יימחק ושום דבר מהחוזה לא יישמר. אי אפשר לבטל את זה.",
  confirmLabel: "כן, למחוק ולבטל",
};

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function ReviewForm({
  draftId,
  extracted,
  apartments,
  picked,
  found,
}: {
  draftId: string;
  extracted: ContractFields | null;
  apartments: ContractApartment[];
  /** The apartment to start with: an id, "new", or "" when nobody picked one yet. */
  picked: string;
  /** The apartment in the list that the contract's own address names, if exactly one does. */
  found: string | null;
}) {
  const [apartment, setApartment] = useState(picked);
  const chosen = apartments.find((a) => a.id === apartment) ?? null;
  const foundApartment = apartments.find((a) => a.id === found) ?? null;
  const [values, setValues] = useState<Record<ScalarKey, string>>(
    () => Object.fromEntries([...FIELDS, ...BEDEK_FIELDS].map((f) => [f.key, str(extracted?.[f.key])])) as Record<ScalarKey, string>,
  );
  const [tenants, setTenants] = useState<TenantRow[]>(() =>
    (extracted?.tenants ?? []).map((t) => ({ name: t.name, phone: str(t.phone) })),
  );
  const [guarantees, setGuarantees] = useState<GuaranteeRow[]>(() =>
    (extracted?.guarantees ?? []).map((g) => ({ kind: g.kind, amount: str(g.amount), notes: str(g.notes) })),
  );
  const [state, setState] = useState<ApproveState>({ status: "idle" });
  const [pending, startTransition] = useTransition();

  // Found by the AI = it returned a value. Everything else is marked "לא נמצא" (also when reading failed).
  const missing = (key: ScalarKey) => !BEDEK_KEYS.includes(key) && missingValue(key);
  const missingValue = (key: ScalarKey) => extracted?.[key] === null || extracted?.[key] === undefined;
  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  // The apartment has a contract already: this file is its addendum, and only the lease's own terms can change.
  const addendum = Boolean(chosen?.hasContract);
  const hidden: ScalarKey[] = chosen ? [...ADDRESS_KEYS, ...(chosen.ownerName || addendum ? OWNER_KEYS : [])] : [];
  const saved = savedValues(chosen);
  const otherTenants =
    addendum && extracted && chosen?.lease?.tenants.length && extracted.tenants.length
      ? !sameTenants(extracted.tenants.map((t) => t.name), chosen.lease.tenants)
      : false;
  // Without a last day the warranty never shows anywhere.
  const endlessBedek =
    !values.bedekEnd && !saved.bedekEnd && Boolean(values.bedekStart || values.bedekContractorName || values.bedekContractorPhone);
  // The contract's own address points at another apartment, or at none like the chosen one: say so, Li decides.
  const mismatch =
    foundApartment && foundApartment.id !== apartment && apartment
      ? `הכתובת בחוזה מתאימה לדירה ${foundApartment.label}. בדקו שבחרתם את הדירה הנכונה.`
      : chosen && extracted?.address && !mentionsAddress(extracted.address, chosen.address)
        ? `בחוזה כתובה הכתובת ${extracted.address}. בדקו שבחרתם את הדירה הנכונה.`
        : null;

  function onApprove(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const sent = addendum ? { ...values, tenants: [], guarantees: [] } : { ...values, tenants, guarantees };
      const result = await approveContract(draftId, apartment, sent, addendum);
      if (result) setState(result);
    });
  }

  function onCancel() {
    startTransition(async () => {
      await cancelDraft(draftId);
    });
  }

  async function onLeave() {
    try {
      await discardDraft(draftId);
    } catch (e) {
      setState({ status: "error", message: "לא הצלחנו לבטל את החוזה. בדקו את החיבור ונסו שוב.", fieldErrors: {} });
      throw e;
    }
  }

  const renderField = (f: Field) => {
    const id = `contract-${f.key}`;
    const isMissing = missing(f.key);
    const err = fieldErrors[f.key];
    const computed =
      f.key === "optionNoticeDate" && extracted?.optionNoticeBefore
        ? noticePeriodText(extracted.optionNoticeBefore)
        : f.key === "bedekEnd" && extracted?.bedekMonths
          ? extracted.bedekMonths === 1
            ? "חודש אחד מתחילת הבדק"
            : `${extracted.bedekMonths} חודשים מתחילת הבדק`
          : null;
    const now = saved[f.key];
    const describedBy = [isMissing ? `${id}-missing` : null, computed ? `${id}-computed` : null, now ? `${id}-now` : null, err ? `${id}-error` : null].filter(Boolean).join(" ");
    return (
      <div key={f.key} className={`field${isMissing ? " field-missing" : ""}`} data-field={f.key}>
        <label htmlFor={id}>{f.label}</label>
        {f.type === "day" ? (
          <DateInput
            id={id}
            defaultValue={values[f.key]}
            onValueChange={(day) => setValues((v) => ({ ...v, [f.key]: day }))}
            describedBy={describedBy || undefined}
            invalid={Boolean(err)}
          />
        ) : (
          <input
            id={id}
            className="input"
            inputMode={f.type === "number" ? "decimal" : undefined}
            dir={f.ltr || f.type !== "text" ? "ltr" : undefined}
            value={values[f.key]}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            aria-describedby={describedBy || undefined}
            aria-invalid={err ? true : undefined}
          />
        )}
        {isMissing && (
          <p id={`${id}-missing`} className="field-hint">
            לא נמצא
          </p>
        )}
        {computed && (
          <p id={`${id}-computed`} className="field-hint">
            חושב לפי החוזה: {computed}
          </p>
        )}
        {now && (
          <p id={`${id}-now`} className="field-hint">
            רשום עכשיו: <bdi>{now}</bdi>
          </p>
        )}
        {err && (
          <p id={`${id}-error`} className="field-error">
            {err}
          </p>
        )}
      </div>
    );
  };

  return (
    <form className="stack" onSubmit={onApprove} aria-label="פרטי החוזה" noValidate>
      <section className="card stack" aria-labelledby="apartment-title">
        <Glass />
        <h2 id="apartment-title" className="card-title">
          הדירה של החוזה
        </h2>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="contract-apartment">לאיזו דירה?</label>
          <ApartmentSelect
            id="contract-apartment"
            apartments={apartments}
            value={apartment}
            onChange={setApartment}
            disabled={pending}
            aria-invalid={fieldErrors.apartment ? true : undefined}
            aria-describedby={fieldErrors.apartment ? "contract-apartment-error" : undefined}
          />
          {fieldErrors.apartment && (
            <p id="contract-apartment-error" className="field-error">
              {fieldErrors.apartment}
            </p>
          )}
        </div>
        {chosen && (
          <p className="muted" style={{ margin: 0 }}>
            {chosen.ownerName ? `בעל הדירה: ${chosen.ownerName}. ` : ""}
            {chosen.lease && !chosen.hasContract
              ? `כבר רשומה כאן שכירות${chosen.lease.tenants.length ? ` של ${chosen.lease.tenants.join(", ")}` : ""}. החוזה ישלים אותה, והדיירים שכבר רשומים יישארו.`
              : ""}
          </p>
        )}
        {chosen && addendum && (
          <p className="notice" role="status">
            לדירה הזו כבר יש חוזה, ולכן הקובץ יישמר כנספח ויעדכן אותו. הדיירים והבטוחות שרשומים נשארים כמו שהם.
          </p>
        )}
        {chosen && otherTenants && (
          <p className="notice notice-warning" role="alert">
            בקובץ רשומים דיירים אחרים: {extracted?.tenants.map((t) => t.name).join(", ")}. אם זה חוזה של דייר חדש,{" "}
            <Link href={`/properties/${chosen.id}/end`} data-leave-ok="">סיימו קודם את החוזה הקיים</Link>.
          </p>
        )}
        {mismatch && (
          <p className="notice notice-warning" role="alert">
            {mismatch}
          </p>
        )}
      </section>

      <section className="card stack" aria-labelledby="details-title">
        <Glass />
        <h2 id="details-title" className="card-title">
          {addendum ? "מה הנספח מעדכן" : chosen ? "פרטי החוזה" : "פרטי הדירה והחוזה"}
        </h2>
        {addendum && (
          <p className="muted" style={{ margin: 0 }}>
            שדה שנשאר ריק שומר על הערך הנוכחי.
          </p>
        )}
        <div className="grid-2">
          {FIELDS.filter((f) => !hidden.includes(f.key)).map(renderField)}
        </div>
      </section>

      <section className="card stack" aria-labelledby="bedek-title">
        <Glass />
        <h2 id="bedek-title" className="card-title">
          תקופת בדק
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          {BEDEK_KEYS.every(missingValue) ? "לא נמצאה בחוזה תקופת בדק. " : ""}
          בתקופת הבדק הקבלן מתקן תקלות בנייה, ולא הספקים שלנו.
        </p>
        <div className="grid-2">{BEDEK_FIELDS.map(renderField)}</div>
        {endlessBedek && (
          <p className="notice notice-warning" role="status">
            בלי תאריך סוף, הדירה לא תסומן בתקופת בדק.
          </p>
        )}
      </section>

      {!addendum && (
        <>
          <section className="card stack" aria-labelledby="tenants-title">
            <Glass />
            <h2 id="tenants-title" className="card-title">
              דיירים
            </h2>
            {tenants.length === 0 && <p className="field-hint">{extracted?.tenants.length ? "" : "לא נמצא"}</p>}
            {tenants.map((t, i) => (
              <fieldset key={i} className="repeat-row stack">
                <legend>דייר {i + 1}</legend>
                <div className="grid-2">
                  {(
                    [
                      ["name", "שם"],
                      ["phone", "טלפון"],
                    ] as const
                  ).map(([key, label]) => {
                    const id = `tenant-${i}-${key}`;
                    const err = fieldErrors[`tenants.${i}.${key}`];
                    return (
                      <div key={key} className="field">
                        <label htmlFor={id}>{label}</label>
                        <input
                          id={id}
                          className="input"
                          dir={key === "name" ? undefined : "ltr"}
                          value={t[key]}
                          onChange={(e) =>
                            setTenants((rows) => rows.map((r, j) => (j === i ? { ...r, [key]: e.target.value } : r)))
                          }
                          aria-invalid={err ? true : undefined}
                        />
                        {err && <p className="field-error">{err}</p>}
                      </div>
                    );
                  })}
                </div>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setTenants((rows) => rows.filter((_, j) => j !== i))}
                  >
                    הסרת דייר
                  </button>
                </div>
              </fieldset>
            ))}
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTenants((rows) => [...rows, { name: "", phone: "" }])}
              >
                <Glass kind="soft" />
                הוספת דייר
              </button>
            </div>
          </section>

          <section className="card stack" aria-labelledby="guarantees-title">
            <Glass />
            <h2 id="guarantees-title" className="card-title">
              בטוחות
            </h2>
            {guarantees.length === 0 && <p className="field-hint">{extracted?.guarantees.length ? "" : "לא נמצא"}</p>}
            {guarantees.map((g, i) => {
              const kindErr = fieldErrors[`guarantees.${i}.kind`];
              const amountErr = fieldErrors[`guarantees.${i}.amount`];
              return (
                <fieldset key={i} className="repeat-row stack">
                  <legend>בטוחה {i + 1}</legend>
                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor={`guarantee-${i}-kind`}>סוג</label>
                      <select
                        id={`guarantee-${i}-kind`}
                        className="select"
                        value={g.kind}
                        onChange={(e) =>
                          setGuarantees((rows) => rows.map((r, j) => (j === i ? { ...r, kind: e.target.value } : r)))
                        }
                        aria-invalid={kindErr ? true : undefined}
                      >
                        <option value="">בחרו סוג</option>
                        {GUARANTEE_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {GUARANTEE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      {kindErr && <p className="field-error">{kindErr}</p>}
                    </div>
                    <div className="field">
                      <label htmlFor={`guarantee-${i}-amount`}>סכום</label>
                      <input
                        id={`guarantee-${i}-amount`}
                        className="input"
                        inputMode="decimal"
                        dir="ltr"
                        value={g.amount}
                        onChange={(e) =>
                          setGuarantees((rows) => rows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))
                        }
                        aria-invalid={amountErr ? true : undefined}
                      />
                      {amountErr && <p className="field-error">{amountErr}</p>}
                    </div>
                    <div className="field">
                      <label htmlFor={`guarantee-${i}-notes`}>הערות</label>
                      <input
                        id={`guarantee-${i}-notes`}
                        className="input"
                        value={g.notes}
                        onChange={(e) =>
                          setGuarantees((rows) => rows.map((r, j) => (j === i ? { ...r, notes: e.target.value } : r)))
                        }
                      />
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => setGuarantees((rows) => rows.filter((_, j) => j !== i))}
                    >
                      הסרת בטוחה
                    </button>
                  </div>
                </fieldset>
              );
            })}
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setGuarantees((rows) => [...rows, { kind: "", amount: "", notes: "" }])}
              >
                <Glass kind="soft" />
                הוספת בטוחה
              </button>
            </div>
          </section>
        </>
      )}

      {state.status === "error" && (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          אשר ושמור
        </button>
        <ConfirmButton
          onConfirm={onCancel}
          disabled={pending}
          {...CANCEL_WORDS}
        >
          ביטול
        </ConfirmButton>
      </div>
      <p className="field-hint">ביטול מוחק את הקובץ שהועלה. &quot;חזרה לרשימה&quot; משאירה אותו ברשימה, בלי לשמור את מה שמילאתם.</p>
      <LeaveGuard active={!pending} {...CANCEL_WORDS} onLeave={onLeave} backTo="/contracts/queue" />
    </form>
  );
}
