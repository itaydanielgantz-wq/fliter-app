"use client";

import { useState, useTransition } from "react";
import { Glass } from "@/components/Glass";
import { extractDraft } from "@/app/contracts/new/actions";

/**
 * "נסו לקרוא שוב" (a failed draft) or "קרא עכשיו" (a draft never read, e.g. the upload tab was closed):
 * reads this one contract again. The action re-renders the queue with the new status.
 */
export function ReadButton({ draftId, label, fileName }: { draftId: string; label: string; fileName: string }) {
  const [pending, start] = useTransition();
  const [failedAgain, setFailedAgain] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        disabled={pending}
        aria-label={`${label}: ${fileName}`}
        onClick={() =>
          start(async () => {
            setFailedAgain(false);
            try {
              const result = await extractDraft(draftId);
              setFailedAgain(result === "failed");
            } catch {
              setFailedAgain(true);
            }
          })
        }
      >
        <Glass kind="action" />
        {pending ? "קורא…" : label}
      </button>
      {failedAgain && (
        <span className="field-error" role="alert">
          עדיין לא הצלחתי לקרוא. אפשר למלא ידנית.
        </span>
      )}
    </>
  );
}
