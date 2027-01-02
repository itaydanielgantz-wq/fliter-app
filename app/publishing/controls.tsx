"use client";

import { useState, useTransition } from "react";
import { DateInput } from "@/components/DateInput";
import { TimeInput } from "@/components/TimeInput";
import { Glass } from "@/components/Glass";
import { renewPostingLink, saveAskedRent, saveListing, scheduleListing, setListingPosted } from "./actions";

/** Runs one action and shows what went wrong. */
function useAction() {
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const run = (action: () => Promise<string | null>, done?: string) =>
    start(async () => {
      const failed = await action().catch(() => "לא הצלחנו לשמור. נסו שוב.");
      setMessage(failed ? { text: failed, error: true } : done ? { text: done, error: false } : null);
    });
  const note = message ? (
    <p className={message.error ? "notice notice-error" : "muted"} role={message.error ? "alert" : "status"}>
      {message.text}
    </p>
  ) : null;
  return { busy, run, note };
}

export function ScheduleButton({ id }: { id: string }) {
  const { busy, run, note } = useAction();
  return (
    <>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => scheduleListing(id))}>
          <Glass kind="action" />
          לקבוע מועד
        </button>
      </div>
      {note}
    </>
  );
}

/** `last`: the rent of the last lease, offered in the field; nothing is saved until the button is pressed. */
export function RentForm({ id, last }: { id: string; last: number | null }) {
  const { busy, run, note } = useAction();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const amount = String(new FormData(e.currentTarget).get("rent") ?? "");
        run(() => saveAskedRent(id, amount));
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-rent`}>שכר מבוקש לחודש, בשקלים</label>
        <input id={`${id}-rent`} name="rent" className="input" inputMode="numeric" autoComplete="off" defaultValue={last ?? ""} />
        {last !== null ? <p className="field-hint">זה השכר בחוזה הקודם. אפשר לשנות לפני השמירה.</p> : null}
      </div>
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Glass kind="action" />
          שמירה וקביעת מועד
        </button>
      </div>
      {note}
    </form>
  );
}

export function PostedButton({ id, posted }: { id: string; posted: boolean }) {
  const { busy, run, note } = useAction();
  return (
    <>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => setListingPosted(id, !posted))}>
          <Glass kind="soft" />
          {posted ? "להחזיר לתור" : "סימון שפורסם"}
        </button>
      </div>
      {note}
    </>
  );
}

export function ListingForm({ id, auto, body, date, time }: { id: string; auto: string; body: string; date: string; time: string }) {
  const { busy, run, note } = useAction();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const text = (k: string) => String(f.get(k) ?? "");
        run(() => saveListing(id, auto, { body: text("body"), date: text("date"), time: text("time") }), "נשמר.");
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-body`}>נוסח הפוסט</label>
        <textarea key={body} id={`${id}-body`} name="body" className="textarea" rows={9} defaultValue={body} />
      </div>
      <div className="listing-when">
        <div className="field">
          <label htmlFor={`${id}-date`}>תאריך פרסום</label>
          <DateInput key={date} id={`${id}-date`} name="date" defaultValue={date} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-time`}>שעת פרסום</label>
          <TimeInput key={time} id={`${id}-time`} name="time" defaultValue={time} />
        </div>
      </div>
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Glass kind="action" />
          שמירה
        </button>
      </div>
      {note}
    </form>
  );
}

export function RenewLink() {
  const { busy, run, note } = useAction();
  return (
    <>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(renewPostingLink, "הקישור הוחלף. צריך לתת ל-Muse את החדש.")}>
        <Glass kind="soft" />
        החלפת הקישור
      </button>
      {note}
    </>
  );
}
