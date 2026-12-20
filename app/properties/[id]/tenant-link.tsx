"use client";

import { useState, useTransition } from "react";
import { regenerateTenantToken } from "./actions";

/**
 * The tenant link `/t/<token>` with "העתק קישור" and "צור קישור חדש".
 * A new link makes the old one stop working, so Li confirms first (inline, in words).
 */
export function TenantLink({ leaseId, origin, token: initialToken }: { leaseId: string; origin: string; token: string }) {
  const [token, setToken] = useState(initialToken);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const url = `${origin}/t/${token}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage({ kind: "ok", text: "הקישור הועתק." });
    } catch {
      setMessage({ kind: "error", text: "לא הצלחנו להעתיק. סמנו את הקישור והעתיקו אותו ידנית." });
    }
  }

  function regenerate() {
    startTransition(async () => {
      const result = await regenerateTenantToken(leaseId);
      setConfirming(false);
      if (result.status === "ok") {
        setToken(result.token);
        setMessage({ kind: "ok", text: "נוצר קישור חדש. הקישור הישן כבר לא עובד." });
      } else {
        setMessage({ kind: "error", text: result.message });
      }
    });
  }

  return (
    <div className="stack">
      <p className="ltr" data-testid="tenant-link" style={{ overflowWrap: "anywhere", margin: 0 }}>
        {url}
      </p>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary" onClick={copy}>
          העתק קישור
        </button>
        {!confirming && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setMessage(null);
              setConfirming(true);
            }}
          >
            צור קישור חדש
          </button>
        )}
      </div>
      {confirming && (
        <div className="notice notice-warning stack" role="alertdialog" aria-label="אישור קישור חדש">
          <p style={{ margin: 0 }}>הקישור הישן יפסיק לעבוד, והדייר יצטרך לקבל את הקישור החדש. ליצור קישור חדש?</p>
          <div className="btn-row">
            <button type="button" className="btn btn-danger" onClick={regenerate} disabled={pending}>
              כן, צור קישור חדש
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)} disabled={pending}>
              ביטול
            </button>
          </div>
        </div>
      )}
      {message && (
        <p className={message.kind === "error" ? "notice notice-error" : "muted"} role={message.kind === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
