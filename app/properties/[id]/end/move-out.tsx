"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { PropertyPhotoUpload } from "../photos";
import { endLease, setGuaranteeReturned } from "./actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { openFaultsNote } from "@/lib/leases/open-faults";

type Guarantee = { id: string; label: string; notes: string | null; returned: boolean };
type OpenFault = { id: string; category: string; description: string | null; arrival: string | null; upcoming: boolean };

/**
 * "עוזבים": move-out photos (recommended, not required), "תשלומים נסגרו", and each guarantee marked returned.
 * The faults still open on the apartment are listed, and named again before the last step; they don't block it.
 * "סיים חוזה" works only when the payments are closed and every guarantee is back; the server checks again.
 */
export function MoveOutChecklist({
  propertyId,
  leaseId,
  moveoutCount,
  guarantees,
  openFaults,
}: {
  propertyId: string;
  leaseId: string;
  moveoutCount: number;
  guarantees: Guarantee[];
  /** Null when they could not be read. */
  openFaults: OpenFault[] | null;
}) {
  const router = useRouter();
  const uid = useId();
  const [paymentsClosed, setPaymentsClosed] = useState(false);
  const [returned, setReturned] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(guarantees.map((g) => [g.id, g.returned])),
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ending, startEnding] = useTransition();

  const faultsNote = openFaults ? openFaultsNote(openFaults) : "לא הצלחנו לבדוק אם נשארו תקלות פתוחות בדירה.";
  const allReturned = guarantees.every((g) => returned[g.id]);
  const canFinish = paymentsClosed && allReturned && busyId === null && !ending;

  async function toggle(id: string, value: boolean) {
    setError(null);
    setBusyId(id);
    setReturned((r) => ({ ...r, [id]: value }));
    const result = await setGuaranteeReturned(id, value);
    setBusyId(null);
    if (result.status === "error") {
      setReturned((r) => ({ ...r, [id]: !value }));
      setError(result.message);
      return;
    }
    router.refresh();
  }

  function finish() {
    setError(null);
    startEnding(async () => {
      const result = await endLease(propertyId, leaseId, paymentsClosed);
      // On success the action redirects to the card; we only get here with an error.
      if (result?.status === "error") setError(result.message);
    });
  }

  return (
    <div className="stack">
      <fieldset className="repeat-row stack">
        <legend>1. תמונות עזיבה</legend>
        <p style={{ margin: 0 }}>
          <strong>תמונות עזיבה: {moveoutCount}</strong>
        </p>
        {moveoutCount === 0 && (
          <p className="notice notice-warning" role="note">
            עדיין אין תמונות עזיבה. מומלץ לצלם את הדירה לפני שמסיימים את החוזה.
          </p>
        )}
        <PropertyPhotoUpload propertyId={propertyId} kind="moveout" />
      </fieldset>

      <fieldset className="repeat-row stack">
        <legend>2. תשלומים</legend>
        <label className="chip chip-choice" htmlFor={`${uid}-payments`}>
          <input
            id={`${uid}-payments`}
            type="checkbox"
            checked={paymentsClosed}
            disabled={ending}
            onChange={(e) => setPaymentsClosed(e.target.checked)}
          />
          תשלומים נסגרו
        </label>
      </fieldset>

      <fieldset className="repeat-row stack">
        <legend>3. בטוחות</legend>
        {guarantees.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            אין בטוחות בחוזה.
          </p>
        ) : (
          <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {guarantees.map((g) => (
              <li key={g.id} className="btn-row" style={{ alignItems: "center" }}>
                <span>
                  <span className="ltr">{g.label}</span>
                  {g.notes ? <span className="muted"> · {g.notes}</span> : null}
                </span>
                <label className="chip chip-choice" htmlFor={`${uid}-g-${g.id}`}>
                  <input
                    id={`${uid}-g-${g.id}`}
                    type="checkbox"
                    checked={!!returned[g.id]}
                    disabled={busyId !== null || ending}
                    onChange={(e) => toggle(g.id, e.target.checked)}
                  />
                  הוחזרה<span className="visually-hidden">: {g.label}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <fieldset className="repeat-row stack">
        <legend>4. תקלות פתוחות</legend>
        {faultsNote ? (
          <p className="notice notice-warning" role="note" style={{ margin: 0 }}>
            {faultsNote} {openFaults ? "כדאי לבדוק את זה לפני שמסיימים את החוזה." : "רעננו את הדף."}
          </p>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            אין תקלות פתוחות.
          </p>
        )}
        {openFaults && openFaults.length > 0 && (
          <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {openFaults.map((f) => (
              <li key={f.id}>
                <Link href={`/tickets/${f.id}`}>
                  {f.category}
                  {f.description ? `: ${f.description}` : ""}
                </Link>
                {f.arrival ? <span className="muted"> · {f.upcoming ? "מועד הגעה" : "מועד ההגעה עבר"}: {f.arrival}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row" style={{ alignItems: "center" }}>
        <ConfirmButton
          onConfirm={finish}
          disabled={!canFinish}
          describedBy={`${uid}-why`}
          title="לסיים את החוזה?"
          text={`${faultsNote ? `${faultsNote} ` : ""}החוזה יסתיים, הדירה תסומן פנויה, והקישור לדייר יפסיק לעבוד. אי אפשר לבטל את זה.`}
          confirmLabel="כן, לסיים את החוזה"
        >
          {ending ? "מסיים…" : "סיים חוזה"}
        </ConfirmButton>
        <span id={`${uid}-why`} className="muted">
          {!paymentsClosed
            ? "סמנו שהתשלומים נסגרו."
            : !allReturned
              ? "סמנו שכל הבטוחות הוחזרו."
              : "החוזה יסתיים, הדירה תסומן פנויה, והקישור לדייר יפסיק לעבוד."}
        </span>
      </div>
    </div>
  );
}
