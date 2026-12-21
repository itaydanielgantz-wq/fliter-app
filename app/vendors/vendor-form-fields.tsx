import type { VendorFormValues } from "./actions";

/** Name, phone and trades fields, shared by the add and edit forms. */
export function VendorFormFields({ idPrefix, values }: { idPrefix: string; values?: Partial<VendorFormValues> }) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-name`}>שם</label>
        <input id={`${idPrefix}-name`} name="name" className="input" required data-required-message="חסר שם לספק." defaultValue={values?.name ?? ""} />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-phone`}>טלפון</label>
        <input
          id={`${idPrefix}-phone`}
          name="phone"
          className="input ltr"
          type="tel"
          inputMode="tel"
          dir="ltr"
          defaultValue={values?.phone ?? ""}
        />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-trades`}>תחומים</label>
        <input
          id={`${idPrefix}-trades`}
          name="trades"
          className="input"
          aria-describedby={`${idPrefix}-trades-hint`}
          defaultValue={values?.trades ?? ""}
        />
        <span id={`${idPrefix}-trades-hint`} className="field-hint">
          מפרידים בפסיק, למשל: חשמל, מזגנים
        </span>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-commission`}>עמלה (%)</label>
        <input
          id={`${idPrefix}-commission`}
          name="commission"
          className="input"
          inputMode="decimal"
          aria-describedby={`${idPrefix}-commission-hint`}
          defaultValue={values?.commission ?? ""}
        />
        <span id={`${idPrefix}-commission-hint`} className="field-hint">
          כמה אחוזים הספק נותן לפליטר מכל עבודה. אם לא ידוע, משאירים ריק.
        </span>
      </div>
    </>
  );
}
