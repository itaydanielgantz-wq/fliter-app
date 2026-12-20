"use client";

import { useActionState } from "react";
import { uploadContracts, type UploadState } from "./actions";

export function UploadForm() {
  const [state, action, pending] = useActionState<UploadState, FormData>(uploadContracts, { status: "idle" });
  return (
    <section className="card" aria-labelledby="upload-title">
      <h2 id="upload-title" className="card-title">
        העלאת חוזים
      </h2>
      <form action={action} aria-labelledby="upload-title">
        <div className="field">
          <label htmlFor="contract-files">קובצי חוזה</label>
          <input
            id="contract-files"
            name="files"
            type="file"
            className="input"
            accept="application/pdf,image/jpeg,image/png"
            multiple
            required
            disabled={pending}
            aria-describedby="contract-files-hint"
          />
          <p id="contract-files-hint" className="field-hint">
            PDF, JPEG או PNG, עד 20 מגה לקובץ ועד 10 קבצים בכל פעם.
          </p>
        </div>
        {state.status === "error" && (
          <p className="field-error" role="alert">
            {state.message}
          </p>
        )}
        {pending && (
          <p className="notice" role="status">
            קורא את החוזים…
          </p>
        )}
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? "קורא את החוזים…" : "העלאה וקריאה"}
          </button>
        </div>
      </form>
    </section>
  );
}
