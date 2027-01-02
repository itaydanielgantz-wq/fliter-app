"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Glass } from "@/components/Glass";
import { DateInput } from "@/components/DateInput";
import { CONTRACT_ACCEPT, checkContractFile, contentTypeOf, contractExtension } from "@/lib/contracts/drafts";
import { noticePeriodText, type NoticePeriod } from "@/lib/leases/option-notice";
import { createClient } from "@/lib/supabase/browser";
import { approveRenewal, cancelRenewal, readRenewal, type RenewalFields } from "./actions";


/** The current lease values, already formatted for display ("כרגע: …"). */
export type CurrentLeaseValues = Record<keyof RenewalFields, string | null>;

const FIELDS: { key: keyof RenewalFields; label: string; type: "date" | "text" }[] = [
  { key: "startDate", label: "תחילת החוזה", type: "date" },
  { key: "endDate", label: "סיום החוזה", type: "date" },
  { key: "rent", label: "שכר דירה חודשי", type: "text" },
  { key: "optionMonths", label: "אופציה (חודשים)", type: "text" },
  { key: "optionNoticeDate", label: "מועד הודעה על אופציה", type: "date" },
];

type Values = Record<keyof RenewalFields, string>;
type Review = { path: string; found: RenewalFields | null; notLease: boolean; noticeBefore?: NoticePeriod | null };

const toValues = (f: RenewalFields | null): Values => ({
  startDate: f?.startDate ?? "",
  endDate: f?.endDate ?? "",
  rent: f?.rent === null || f?.rent === undefined ? "" : String(f.rent),
  optionMonths: f?.optionMonths === null || f?.optionMonths === undefined ? "" : String(f.optionMonths),
  optionNoticeDate: f?.optionNoticeDate ?? "",
});

/**
 * "ממשיכים": upload the addendum or new contract straight from the browser to the private bucket
 * (contracts/<uuid>.<ext>, RLS lets only Tal and Li write there), then the server reads it with Claude.
 * Li checks only the dates, rent and option. Nothing is saved until "אשר ושמור"; "ביטול" deletes the file.
 */
export function RenewalForm({
  propertyId,
  leaseId,
  current,
}: {
  propertyId: string;
  leaseId: string;
  current: CurrentLeaseValues;
}) {
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<"idle" | "uploading" | "reading">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [values, setValues] = useState<Values>(toValues(null));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, startSaving] = useTransition();
  const [cancelling, startCancel] = useTransition();
  const busy = phase !== "idle" || saving || cancelling;

  async function uploadAndRead() {
    setError(null);
    const file = inputRef.current?.files?.[0];
    if (!file) return setError("בחרו קובץ.");
    const problem = checkContractFile(file);
    if (problem) return setError(problem);
    const ext = contractExtension(file)!;

    setPhase("uploading");
    const path = `contracts/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await createClient()
      .storage.from("private")
      .upload(path, file, { contentType: contentTypeOf(ext), upsert: false });
    if (uploadError) {
      setPhase("idle");
      return setError("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
    }

    setPhase("reading");
    try {
      const result = await readRenewal(propertyId, path);
      if (result.status === "error") {
        await cancelRenewal(path);
        return setError(result.message);
      }
      setReview({ path, found: result.fields, notLease: result.notLease, noticeBefore: result.noticeBefore });
      setValues(toValues(result.fields));
      setFieldErrors({});
    } catch {
      await cancelRenewal(path).catch(() => undefined);
      setError("לא הצלחנו לקרוא את הקובץ. נסו שוב.");
    } finally {
      setPhase("idle");
    }
  }

  function save() {
    if (!review) return;
    startSaving(async () => {
      const result = await approveRenewal(propertyId, leaseId, review.path, values);
      // On success the action redirects to the card; we only get here with an error.
      if (result?.status === "error") {
        setError(result.message);
        setFieldErrors(result.fieldErrors);
      }
    });
  }

  function cancel() {
    if (!review) return;
    const path = review.path;
    startCancel(async () => {
      await cancelRenewal(path);
      setReview(null);
      setValues(toValues(null));
      setError(null);
      setFieldErrors({});
      if (inputRef.current) inputRef.current.value = "";
      setPickedName(null);
    });
  }

  if (!review) {
    return (
      <div className="stack">
        <div className="field">
          <span className="label">קובץ הנספח או החוזה החדש</span>
          {/* The native file input shows the browser's own English words; a Hebrew label-button stands in for it. */}
          <input
            ref={inputRef}
            id={`${uid}-file`}
            className="visually-hidden file-pick-input"
            type="file"
            accept={CONTRACT_ACCEPT}
            aria-label="קובץ הנספח או החוזה החדש"
            disabled={busy}
            aria-describedby={`${uid}-file-hint`}
            onChange={(e) => {
              setPickedName(e.target.files?.[0]?.name ?? null);
              setError(null);
            }}
          />
          <label htmlFor={`${uid}-file`} className="btn btn-secondary file-pick">
            <Glass kind="soft" />
            בחירת קובץ
          </label>
          <p id={`${uid}-file-hint`} className="field-hint">
            {pickedName ? (
              <>
                נבחר: <bdi>{pickedName}</bdi>.{" "}
              </>
            ) : null}
            <bdi dir="ltr">PDF, Word, JPEG</bdi> או <bdi dir="ltr">PNG</bdi>, עד 20 מגה.
          </p>
        </div>
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        <p role="status" aria-live="polite" className="muted" style={{ margin: 0 }}>
          {phase === "uploading" && "מעלה את הקובץ…"}
          {phase === "reading" && "קורא את הקובץ…"}
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={uploadAndRead} disabled={busy}>
            <Glass kind="action" />
            העלאה וקריאה
          </button>
        </div>
      </div>
    );
  }

  const failed = review.found === null;
  return (
    <section className="stack" aria-labelledby={`${uid}-review`} data-path={review.path}>
      <h3 id={`${uid}-review`} style={{ margin: 0 }}>
        בדיקת החידוש
      </h3>
      {failed ? (
        <p className="notice notice-warning" role="status">
          לא הצלחתי לקרוא, מלאו ידנית
        </p>
      ) : review.notLease ? (
        <p className="notice notice-warning" role="status">
          זה לא נראה כמו חוזה שכירות או נספח. בדקו את הקובץ לפני השמירה.
        </p>
      ) : null}
      <p className="muted" style={{ margin: 0 }}>
        שדה שנשאר ריק שומר על הערך הנוכחי.
      </p>
      <div className="grid-2">
        {FIELDS.map(({ key, label, type }) => {
          const missing = !failed && (review.found?.[key] ?? null) === null;
          const id = `${uid}-${key}`;
          return (
            <div key={key} className={`field${missing ? " field-missing" : ""}`} data-field={key}>
              <label htmlFor={id}>{label}</label>
              {type === "date" ? (
                <DateInput
                  id={id}
                  defaultValue={values[key]}
                  disabled={saving || cancelling}
                  describedBy={`${id}-hint`}
                  invalid={Boolean(fieldErrors[key])}
                  onValueChange={(value) => setValues((v) => ({ ...v, [key]: value }))}
                />
              ) : (
                <input
                  id={id}
                  className="input"
                  inputMode="decimal"
                  value={values[key]}
                  disabled={saving || cancelling}
                  aria-describedby={`${id}-hint`}
                  aria-invalid={fieldErrors[key] ? true : undefined}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                />
              )}
              <p id={`${id}-hint`} className="field-hint">
                {missing ? "לא נמצא. " : ""}
                {key === "optionNoticeDate" && review.noticeBefore ? `חושב לפי החוזה: ${noticePeriodText(review.noticeBefore)}. ` : ""}
                כרגע:{" "}
                {current[key] ? <span className="ltr">{current[key]}</span> : "אין"}
              </p>
              {fieldErrors[key] && <p className="field-error">{fieldErrors[key]}</p>}
            </div>
          );
        })}
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving || cancelling}>
          <Glass kind="action" />
          {saving ? "שומר…" : "אשר ושמור"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={cancel} disabled={saving || cancelling}>
          <Glass kind="soft" />
          ביטול
        </button>
      </div>
    </section>
  );
}
