"use client";

import { useActionState, useState } from "react";
import { Glass } from "@/components/Glass";
import { SendWhatsApp } from "@/components/SendWhatsApp";
import { useRequiredCheck } from "@/lib/forms/required";
import { vendorGreetingMessage } from "@/lib/messages/templates";
import { updateVendor, type VendorFormState } from "./actions";
import { VendorFormFields } from "./vendor-form-fields";

export type VendorRowData = { id: string; name: string; phone: string | null; trades: string[]; commission: number | null };

const COLUMNS = 5;

export function VendorRow({ vendor }: { vendor: VendorRowData }) {
  const [open, setOpen] = useState<"none" | "edit" | "message">("none");
  const [state, action, pending] = useActionState<VendorFormState, FormData>(updateVendor, { status: "idle" });
  const required = useRequiredCheck();

  // Close the edit form once a save went through (the action revalidates the page data).
  // Adjusting state during render when the action result changes, as React recommends, not in an effect.
  const [seenState, setSeenState] = useState(state);
  if (seenState !== state) {
    setSeenState(state);
    if (state.status === "ok") setOpen("none");
  }

  const values =
    state.status === "error"
      ? state.values
      : { name: vendor.name, phone: vendor.phone ?? "", trades: vendor.trades.join(", "), commission: vendor.commission === null ? "" : String(vendor.commission) };

  return (
    <>
      <tr>
        <td data-label="שם">{vendor.name}</td>
        <td data-label="תחומים">{vendor.trades.length ? vendor.trades.join(", ") : <span className="muted">—</span>}</td>
        <td data-label="טלפון">
          {vendor.phone ? <span className="ltr">{vendor.phone}</span> : <span className="muted">חסר טלפון</span>}
        </td>
        <td data-label="עמלה">
          {vendor.commission !== null ? <span className="ltr">{vendor.commission}%</span> : <span className="muted">לא ידוע</span>}
        </td>
        <td data-label="פעולות">
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary"
              aria-expanded={open === "edit"}
              onClick={() => setOpen(open === "edit" ? "none" : "edit")}
            >
              <Glass kind="soft" />
              עריכה
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              aria-expanded={open === "message"}
              onClick={() => setOpen(open === "message" ? "none" : "message")}
            >
              <Glass kind="soft" />
              שלח הודעה
            </button>
          </div>
        </td>
      </tr>
      {open === "edit" && (
        <tr>
          <td colSpan={COLUMNS}>
            <form
              key={state.status === "error" ? JSON.stringify(state.values) : "edit"}
              action={action}
              onSubmit={required.onSubmit}
              noValidate
              aria-label={`עריכת ${vendor.name}`}
            >
              <input type="hidden" name="id" value={vendor.id} />
              <div className="grid-2">
                <VendorFormFields idPrefix={`edit-${vendor.id}`} values={values} />
              </div>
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
                  <Glass kind="action" />
                  שמירה
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setOpen("none")}>
                  <Glass kind="soft" />
                  ביטול
                </button>
              </div>
            </form>
          </td>
        </tr>
      )}
      {open === "message" && (
        <tr>
          <td colSpan={COLUMNS}>
            <SendWhatsApp
              name={vendor.name}
              phone={vendor.phone}
              message={vendorGreetingMessage({ vendorName: vendor.name })}
            />
          </td>
        </tr>
      )}
    </>
  );
}
