"use client";

import { useActionState } from "react";
import { Glass } from "@/components/Glass";
import { URGENCY_LABELS, type Triage } from "@/lib/ai/schemas";
import { confirmTriage, suggestTriage, type TriageState } from "./triage-actions";

const IDLE: TriageState = { status: "idle" };

/**
 * "הצעת מיון": Claude suggests a category, urgency, vendor and a line for the vendor; Li confirms.
 * Until she confirms, nothing on the ticket changes.
 */
export function TriagePanel({
  ticketId,
  triage,
  confirmed,
  vendorName,
  bedekContractor,
}: {
  ticketId: string;
  triage: Triage | null;
  confirmed: boolean;
  vendorName: string | null;
  /** The bedek contractor's name, when the apartment is in its bedek period. */
  bedekContractor: string | null;
}) {
  const [suggestState, suggest, suggesting] = useActionState(suggestTriage, IDLE);
  const [confirmState, confirm, confirming] = useActionState(confirmTriage, IDLE);
  const error = [suggestState, confirmState].find((s) => s.status === "error");

  return (
    <div className="stack">
      {triage ? (
        <dl className="facts" aria-label="הצעת המיון">
          <dt>תחום</dt>
          <dd>{triage.category}</dd>
          <dt>דחיפות</dt>
          <dd>
            <span className={`status status-urgency-${triage.urgency}`}>{URGENCY_LABELS[triage.urgency]}</span>
          </dd>
          <dt>ספק מוצע</dt>
          <dd>
            {triage.bedek ? (
              <>קבלן הבדק{bedekContractor ? `: ${bedekContractor}` : ""}</>
            ) : (
              (vendorName ?? <span className="muted">אין ספק מתאים בספר הספקים</span>)
            )}
          </dd>
          <dt>לספק</dt>
          <dd>{triage.vendorNote}</dd>
          <dt>למה</dt>
          <dd className="muted">{triage.reason}</dd>
        </dl>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          המערכת יכולה להציע תחום, דחיפות וספק לפי התיאור. זו הצעה בלבד: שום דבר לא משתנה בלי אישור.
        </p>
      )}

      {triage?.bedek ? (
        <p className="notice notice-warning" role="note" style={{ margin: 0 }}>
          נראה שזו תקלת בנייה בתקופת הבדק, ולכן לא הוצע בעל מקצוע בתשלום. ההודעה לקבלן הבדק נמצאת בראש הדף.
        </p>
      ) : null}

      {confirmed ? (
        <p className="notice" role="status" style={{ margin: 0 }}>
          {triage?.bedek
            ? "המיון אושר. התקלה עוברת לקבלן הבדק."
            : <>המיון אושר. הספק וההודעה כבר מוכנים בשלב {"\"שליחה לספק\""}.</>}
        </p>
      ) : null}

      <div className="btn-row">
        {triage && !confirmed ? (
          <form action={confirm}>
            <input type="hidden" name="ticketId" value={ticketId} />
            <button type="submit" className="btn btn-primary" disabled={confirming}>
              <Glass kind="action" />
              אישור המיון
            </button>
          </form>
        ) : null}
        <form action={suggest}>
          <input type="hidden" name="ticketId" value={ticketId} />
          <button type="submit" className="btn btn-secondary" disabled={suggesting}>
            <Glass kind="soft" />
            {suggesting ? "חושב…" : triage ? "הצעה חדשה" : "הצעת מיון"}
          </button>
        </form>
      </div>
      {error && error.status === "error" ? (
        <p className="notice notice-error" role="alert" style={{ margin: 0 }}>
          {error.message}
        </p>
      ) : (
        <p className="muted" role="status" aria-live="polite" style={{ margin: 0 }}>
          {suggestState.status === "ok" && !confirmed && triage ? "הנה ההצעה. בדקו ואשרו או בקשו הצעה חדשה." : ""}
        </p>
      )}
      <p className="muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
        ההצעה נוצרת בעזרת בינה מלאכותית ויכולה לטעות.
      </p>
    </div>
  );
}
