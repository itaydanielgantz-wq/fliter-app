"use client";

import { useId, useState, useTransition } from "react";
import { DateInput } from "@/components/DateInput";
import { Glass } from "@/components/Glass";
import { approvePost, cancelPost } from "./actions";

/** Tal or Li approve the wording and the day; until then Muse does not see the post. */
export function ApprovePost({ postKey, date, approved, title }: { postKey: string; date: string; approved: boolean; title: string }) {
  const id = useId();
  const [day, setDay] = useState(date);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const run = (action: () => Promise<string | null>) =>
    start(async () => setError(await action().catch(() => "לא הצלחנו לשמור. נסו שוב.")));
  return (
    <div className="stack">
      <div className="field">
        <label htmlFor={id}>יום הפרסום בעמוד העסקי</label>
        <DateInput id={id} defaultValue={date} onValueChange={setDay} />
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => approvePost(postKey, day))} aria-label={`${approved ? "שינוי היום" : "אישור לפרסום"}: ${title}`}>
          <Glass kind="action" />
          {approved ? "שינוי היום" : "אישור לפרסום"}
        </button>
        {approved ? (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => cancelPost(postKey))} aria-label={`ביטול האישור: ${title}`}>
            <Glass kind="soft" />
            ביטול האישור
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
