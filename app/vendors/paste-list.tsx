"use client";

import { useState, useTransition } from "react";
import { Glass } from "@/components/Glass";
import { parseVendorList, type ParsedVendor } from "@/lib/vendors/parse";
import { toWaNumber } from "@/lib/whatsapp/link";
import { addVendorList, type PasteListState } from "./actions";

/** "הדבקת רשימה": paste lines, see how they were read, then save them all at once. */
export function PasteList() {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ParsedVendor[] | null>(null);
  const [result, setResult] = useState<PasteListState>({ status: "idle" });
  const [pending, startTransition] = useTransition();

  const toSave = preview?.filter((v) => v.name) ?? [];

  function save() {
    startTransition(async () => {
      const res = await addVendorList(text);
      setResult(res);
      if (res.status === "ok") {
        setText("");
        setPreview(null);
      }
    });
  }

  return (
    <section className="card" aria-labelledby="paste-list-title">
      <Glass />
      <h2 id="paste-list-title" className="card-title">
        הדבקת רשימה
      </h2>
      <div className="field">
        <label htmlFor="paste-list-text">רשימת ספקים</label>
        <textarea
          id="paste-list-text"
          className="textarea"
          value={text}
          aria-describedby="paste-list-hint"
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
        />
        <span id="paste-list-hint" className="field-hint">
          ספק בכל שורה, למשל: יוסי – אינסטלציה – 050-1234567 – 10%
        </span>
      </div>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!text.trim()}
          onClick={() => {
            setResult({ status: "idle" });
            setPreview(parseVendorList(text));
          }}
        >
          <Glass kind="soft" />
          תצוגה מקדימה
        </button>
      </div>
      {result.status === "ok" && (
        <p className="muted" role="status">
          נשמרו {result.count} ספקים.
        </p>
      )}
      {result.status === "error" && (
        <p className="field-error" role="alert">
          {result.message}
        </p>
      )}
      {preview && (
        <section aria-label="תצוגה מקדימה" className="stack" style={{ marginBlockStart: "var(--space-4)" }}>
          {preview.length === 0 ? (
            <p className="muted">לא מצאנו ספקים ברשימה.</p>
          ) : (
            <div className="table-wrap">
              <table className="table table-stack">
                <thead>
                  <tr>
                    <th scope="col">שם</th>
                    <th scope="col">תחומים</th>
                    <th scope="col">טלפון</th>
                    <th scope="col">עמלה</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((v, i) => (
                    <tr key={i}>
                      <td data-label="שם">{v.name || <span className="field-error">חסר שם, השורה לא תישמר</span>}</td>
                      <td data-label="תחומים">{v.trades.join(", ") || <span className="muted">—</span>}</td>
                      <td data-label="טלפון">
                        {!v.phone ? (
                          <span className="muted">חסר טלפון</span>
                        ) : (
                          <>
                            <span className="ltr">{v.phone}</span>
                            {!toWaNumber(v.phone) && <span className="field-error"> (מספר לא תקין)</span>}
                          </>
                        )}
                      </td>
                      <td data-label="עמלה">
                        {v.commission === null ? <span className="muted">—</span> : <span className="ltr">{v.commission}%</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {toSave.length > 0 && (
            <div className="btn-row">
              <button type="button" className="btn btn-primary" disabled={pending} onClick={save}>
                <Glass kind="action" />
                {toSave.length === 1 ? "שמירת ספק אחד" : `שמירת ${toSave.length} ספקים`}
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
