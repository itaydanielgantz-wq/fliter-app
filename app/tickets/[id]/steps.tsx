"use client";

import { useActionState, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { DateInput } from "@/components/DateInput";
import { Glass } from "@/components/Glass";
import { ConfirmDialog } from "@/components/ConfirmButton";
import { SendWhatsApp } from "@/components/SendWhatsApp";
import { useRequiredCheck } from "@/lib/forms/required";
import { ownerApprovalMessage, tenantArrivalMessage, vendorMessage } from "@/lib/messages/templates";
import { profit, usualCommission } from "@/lib/tickets/flags";
import { formatShekels, PAYER_LABELS, type Payer } from "@/lib/tickets/format";
import { unapprovedCharge, unapprovedChargeText } from "@/lib/tickets/owner-charge";
import {
  closeTicket,
  logMessage,
  logVendorMessage,
  recordOwnerApproval,
  resolveByPhone,
  saveEstimate,
  scheduleArrival,
  type MessageTo,
  type StepState,
} from "./actions";

const IDLE: StepState = { status: "idle" };

function StepResult({ state, ok, missing }: { state: StepState; ok?: string; missing?: string | null }) {
  if (missing) {
    return (
      <p className="notice notice-error" role="alert">
        {missing}
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p className="notice notice-error" role="alert">
        {state.message}
      </p>
    );
  }
  return (
    <p role="status" aria-live="polite" className="muted" style={{ margin: 0 }}>
      {state.status === "ok" && ok ? ok : ""}
    </p>
  );
}

/** A SendWhatsApp whose opening is logged on the timeline (owner, tenant or bedek contractor). */
export function LoggedWhatsApp({
  ticketId,
  to,
  name,
  phone,
  message,
}: {
  ticketId: string;
  to: MessageTo;
  name: string;
  phone: string | null;
  message: string;
}) {
  return <SendWhatsApp name={name} phone={phone} message={message} onSend={() => logMessage(ticketId, to)} />;
}

/** 4. "פתרתי בשיחה" with a note. */
export function ResolveStep({ ticketId }: { ticketId: string }) {
  const uid = useId();
  const [state, action, pending] = useActionState(resolveByPhone, IDLE);
  const required = useRequiredCheck();
  return (
    <form action={action} onSubmit={required.onSubmit} noValidate className="stack">
      <input type="hidden" name="ticketId" value={ticketId} />
      <div className="field">
        <label htmlFor={`${uid}-note`}>מה סוכם בשיחה</label>
        <textarea id={`${uid}-note`} name="note" className="textarea" rows={2} required data-required-message="כתבו בקצרה מה סוכם בשיחה." maxLength={1000} />
      </div>
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          פתרתי בשיחה
        </button>
      </div>
      <StepResult state={state} missing={required.message} />
    </form>
  );
}

export type VendorOption = { id: string; name: string; phone: string | null; trades: string[] };

/** 5. Trade first, then the vendor, then the WhatsApp message with the address and the tenant's details. */
export function VendorStep({
  ticketId,
  vendors,
  currentVendorId,
  address,
  description,
  tenantName,
  tenantPhone,
  photosUrl,
}: {
  ticketId: string;
  vendors: VendorOption[];
  currentVendorId: string | null;
  address: string;
  description: string;
  tenantName: string;
  tenantPhone: string;
  /** The link to the fault's photos, or null when it has none. */
  photosUrl: string | null;
}) {
  const uid = useId();
  const trades = useMemo(
    () => [...new Set(vendors.flatMap((v) => v.trades))].sort((a, b) => a.localeCompare(b, "he")),
    [vendors],
  );
  const current = vendors.find((v) => v.id === currentVendorId) ?? null;
  const [trade, setTrade] = useState("");
  const [vendorId, setVendorId] = useState(current?.id ?? "");
  const shown = trade ? vendors.filter((v) => v.trades.includes(trade)) : vendors;
  const vendor = vendors.find((v) => v.id === vendorId) ?? null;

  return (
    <div className="stack">
      <div className="grid-2">
        <div className="field">
          <label htmlFor={`${uid}-trade`}>תחום</label>
          <select
            id={`${uid}-trade`}
            className="select"
            value={trade}
            onChange={(e) => {
              const t = e.target.value;
              setTrade(t);
              if (t && vendor && !vendor.trades.includes(t)) setVendorId("");
            }}
          >
            <option value="">כל התחומים</option>
            {trades.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-vendor`}>ספק</label>
          <select id={`${uid}-vendor`} className="select" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
            <option value="">בחרו ספק</option>
            {shown.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {vendor ? (
        <SendWhatsApp
          key={vendor.id}
          name={vendor.name}
          phone={vendor.phone}
          message={vendorMessage({ vendorName: vendor.name, address, description, tenantName, tenantPhone, photosUrl })}
          onSend={() => logVendorMessage(ticketId, vendor.id)}
        />
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          {vendors.length ? "בחרו ספק כדי לראות את ההודעה." : "אין עדיין ספקים בספר הספקים."}
        </p>
      )}
    </div>
  );
}

/** 6. Estimated cost; above the apartment's limit the fault waits for the owner: the owner message and the approval. */
export function CostStep({
  ticketId,
  estimatedCost,
  approvalLimit,
  needsApproval,
  approvedOn,
  approvalNote,
  owner,
  address,
  description,
  today,
}: {
  ticketId: string;
  estimatedCost: number | null;
  approvalLimit: number;
  needsApproval: boolean;
  approvedOn: string | null;
  approvalNote: string | null;
  owner: { name: string; phone: string | null } | null;
  address: string;
  description: string;
  today: string;
}) {
  const uid = useId();
  const [state, action, pending] = useActionState(saveEstimate, IDLE);
  const [approval, approve, approving] = useActionState(recordOwnerApproval, IDLE);
  const costCheck = useRequiredCheck();
  const approvalCheck = useRequiredCheck();

  return (
    <div className="stack">
      <form action={action} onSubmit={costCheck.onSubmit} noValidate className="stack">
        <input type="hidden" name="ticketId" value={ticketId} />
        <div className="field">
          <label htmlFor={`${uid}-cost`}>הערכת עלות (₪)</label>
          <input
            id={`${uid}-cost`}
            name="estimatedCost"
            className="input"
            inputMode="decimal"
            defaultValue={estimatedCost ?? ""}
            required
            data-required-message="כתבו סכום במספרים, למשל 800."
          />
          <p className="field-hint">
            סף האישור של הדירה: <span className="ltr">{formatShekels(approvalLimit)}</span>
          </p>
        </div>
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            <Glass kind="action" />
            שמירת העלות
          </button>
        </div>
        <StepResult state={state} ok="העלות נשמרה." missing={costCheck.message} />
      </form>

      {needsApproval && estimatedCost !== null && (
        <div className="stack">
          <p className="notice notice-warning" role="note">
            העלות מעל סף האישור של הדירה (<span className="ltr">{formatShekels(approvalLimit)}</span>). התקלה
            ממתינה לאישור בעלים עד שמסמנים כאן שהוא אישר.
          </p>
          {owner && (
            <LoggedWhatsApp
              ticketId={ticketId}
              to="owner"
              name={owner.name}
              phone={owner.phone}
              message={ownerApprovalMessage({ ownerName: owner.name, address, description, estimatedCost })}
            />
          )}
          {approvedOn ? (
            <p className="notice" role="status">
              בעל הדירה אישר ב-<span className="ltr">{approvedOn}</span>
              {approvalNote ? `: ${approvalNote}` : ""}
            </p>
          ) : (
            <form action={approve} onSubmit={approvalCheck.onSubmit} noValidate className="stack">
              <input type="hidden" name="ticketId" value={ticketId} />
              <div className="grid-2">
                <div className="field">
                  <label htmlFor={`${uid}-approved-on`}>תאריך האישור</label>
                  <DateInput id={`${uid}-approved-on`} name="approvedOn" defaultValue={today} requiredMessage="בחרו את תאריך האישור." />
                </div>
                <div className="field">
                  <label htmlFor={`${uid}-approval-note`}>הערה</label>
                  <input id={`${uid}-approval-note`} name="note" className="input" maxLength={1000} />
                </div>
              </div>
              <div className="btn-row">
                <button type="submit" className="btn btn-primary" disabled={approving}>
                  <Glass kind="action" />
                  בעל הדירה אישר
                </button>
              </div>
              <StepResult state={approval} missing={approvalCheck.message} />
            </form>
          )}
        </div>
      )}
      {!needsApproval && approvedOn && (
        <p className="muted" style={{ margin: 0 }}>
          בעל הדירה אישר ב-<span className="ltr">{approvedOn}</span>
          {approvalNote ? `: ${approvalNote}` : ""}
        </p>
      )}
    </div>
  );
}

/** 7. Arrival time (Israel time); once set, the message to the tenant. */
export function ArrivalStep({
  ticketId,
  scheduledLocal,
  arrivalText,
  tenant,
  vendorName,
}: {
  ticketId: string;
  scheduledLocal: string | null;
  arrivalText: string | null;
  tenant: { name: string; phone: string | null } | null;
  vendorName: string;
}) {
  const uid = useId();
  const [state, action, pending] = useActionState(scheduleArrival, IDLE);
  const required = useRequiredCheck();
  return (
    <div className="stack">
      <form action={action} onSubmit={required.onSubmit} noValidate className="stack">
        <input type="hidden" name="ticketId" value={ticketId} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor={`${uid}-date`}>תאריך ההגעה</label>
            <DateInput id={`${uid}-date`} name="arrivalDate" defaultValue={scheduledLocal?.slice(0, 10)} requiredMessage="בחרו תאריך ושעה." />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-time`}>שעת ההגעה</label>
            <input
              id={`${uid}-time`}
              name="arrivalTime"
              type="time"
              className="input"
              defaultValue={scheduledLocal?.slice(11) ?? ""}
              required
              data-required-message="בחרו תאריך ושעה."
            />
            <p className="field-hint">לפי שעון ישראל.</p>
          </div>
        </div>
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            <Glass kind="action" />
            שמירת המועד
          </button>
        </div>
        <StepResult state={state} ok="המועד נשמר." missing={required.message} />
      </form>
      {arrivalText &&
        (tenant ? (
          <LoggedWhatsApp
            key={arrivalText}
            ticketId={ticketId}
            to="tenant"
            name={tenant.name}
            phone={tenant.phone}
            message={tenantArrivalMessage({ tenantName: tenant.name, vendorName, when: arrivalText })}
          />
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            אין דייר בחוזה של התקלה הזו, אז אין למי לשלוח הודעה.
          </p>
        ))}
    </div>
  );
}

function toNumber(s: string): number | null {
  const clean = s.replace(/[,\s₪]/g, "");
  if (clean === "") return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

/**
 * 8. Close: vendor cost, who pays, the owner charge, the vendor's commission, and the profit shown as they type.
 * A vendor with a usual commission fills the amount in from the cost, until Li writes another one.
 * A charge the owner did not approve asks first; the server checks it again.
 */
export function CloseStep({
  ticketId,
  commissionPercent,
  approvalLimit,
  estimatedCost,
  approved,
}: {
  ticketId: string;
  commissionPercent: number | null;
  approvalLimit: number;
  estimatedCost: number | null;
  approved: boolean;
}) {
  const uid = useId();
  const [state, action, pending] = useActionState(closeTicket, IDLE);
  const required = useRequiredCheck();
  const [vendorCost, setVendorCost] = useState("");
  const [ownerCharge, setOwnerCharge] = useState("");
  const [typedCommission, setTypedCommission] = useState<string | null>(null);
  const usual = usualCommission(toNumber(vendorCost), commissionPercent);
  const commission = typedCommission ?? (usual === null ? "" : String(usual));
  const [payer, setPayer] = useState<Payer | null>(null); // for the profit; the select keeps its own value
  const p = profit(toNumber(ownerCharge), toNumber(vendorCost), toNumber(commission), payer);
  const form = useRef<HTMLFormElement>(null);
  const confirmed = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [warning, setWarning] = useState<{ amount: number; text: string; approved: boolean } | null>(null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    required.onSubmit(e);
    if (e.defaultPrevented) return;
    const unapproved = unapprovedCharge({
      payer: new FormData(e.currentTarget).get("payer") as Payer | null,
      vendorCost: toNumber(vendorCost),
      ownerCharge: toNumber(ownerCharge),
      limit: approvalLimit,
      estimatedCost,
      approved,
    });
    if (!unapproved || confirmed.current?.value === String(unapproved.amount)) return;
    e.preventDefault();
    setWarning({ amount: unapproved.amount, text: unapprovedChargeText(unapproved, approvalLimit), approved: unapproved.approvedCost !== null });
    dialog.current?.showModal();
  }

  return (
    <form ref={form} action={action} onSubmit={onSubmit} onReset={() => setPayer(null)} noValidate className="stack">
      <input type="hidden" name="ticketId" value={ticketId} />
      <input ref={confirmed} type="hidden" name="confirmedCharge" defaultValue="" />
      <ConfirmDialog
        ref={dialog}
        title={warning?.approved ? "לסגור בסכום גבוה מההערכה?" : "לסגור בלי אישור בעל הדירה?"}
        text={warning?.text}
        confirmLabel={warning?.approved ? "כן, לסגור בכל זאת" : "כן, לסגור בלי אישור"}
        onConfirm={() => {
          if (!warning || !confirmed.current) return;
          confirmed.current.value = String(warning.amount);
          form.current?.requestSubmit();
        }}
      />
      <div className="grid-2">
        <div className="field">
          <label htmlFor={`${uid}-vendor-cost`}>עלות הספק (₪)</label>
          <input
            id={`${uid}-vendor-cost`}
            name="vendorCost"
            className="input"
            inputMode="decimal"
            required
            data-required-message="כתבו את עלות הספק במספרים."
            value={vendorCost}
            onChange={(e) => setVendorCost(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-payer`}>מי משלם</label>
          <select
            id={`${uid}-payer`}
            name="payer"
            className="select"
            required
            data-required-message="בחרו מי משלם."
            defaultValue=""
            onChange={(e) => setPayer(e.target.value as Payer)}
          >
            <option value="" disabled>
              בחרו
            </option>
            <option value="owner">{PAYER_LABELS.owner}</option>
            <option value="tenant">{PAYER_LABELS.tenant}</option>
            <option value="fliter">{PAYER_LABELS.fliter}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-charge`}>חיוב בעל הדירה (₪)</label>
          <input
            id={`${uid}-charge`}
            name="ownerCharge"
            className="input"
            inputMode="decimal"
            value={ownerCharge}
            onChange={(e) => setOwnerCharge(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-commission`}>עמלה מהספק (₪)</label>
          <input
            id={`${uid}-commission`}
            name="commission"
            className="input"
            inputMode="decimal"
            value={commission}
            onChange={(e) => setTypedCommission(e.target.value)}
          />
          {commissionPercent !== null ? (
            <p className="field-hint">
              העמלה הרגילה של הספק: <span className="ltr">{commissionPercent}%</span>
            </p>
          ) : null}
        </div>
      </div>
      <p aria-live="polite" style={{ margin: 0 }}>
        {p !== null ? <strong>רווח: {formatShekels(p)}</strong> : <span className="muted">הרווח יופיע כשיהיו חיוב לבעל הדירה או עמלה.</span>}
      </p>
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Glass kind="action" />
          סגירת התקלה
        </button>
      </div>
      <StepResult state={state} missing={required.message} />
    </form>
  );
}
