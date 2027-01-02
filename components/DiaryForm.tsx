"use client";

import { useRef, useState, useTransition } from "react";
import { DateInput } from "./DateInput";
import { Glass } from "./Glass";
import { TimeInput } from "./TimeInput";
import { addEntry } from "@/app/diary/actions";
import { Icon } from "@/components/Icon";
import { ASSIGNEE_LABELS, ASSIGNEES, ENTRY_KIND_LABELS, ENTRY_KINDS, MAX_ENTRY, type EntryInput } from "@/lib/diary/entries";

const EMPTY: EntryInput = { text: "", kind: "task", date: "", time: "", assignee: "" };

/** One field for a new task. The kind, day, hour and person are under "עוד פרטים" (a meeting or a conference needs a day). */
export function DiaryForm({ today }: { today: string }) {
  const [values, setValues] = useState(EMPTY);
  const [saved, setSaved] = useState(0); // new date and hour fields after each entry
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [saving, startSaving] = useTransition();
  const textRef = useRef<HTMLInputElement>(null);
  const set = (key: keyof EntryInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startSaving(async () => {
      const problem = await addEntry(values).catch(() => "לא הצלחנו לשמור. נסו שוב.");
      setError(problem);
      if (problem) return;
      setValues(EMPTY);
      setSaved((n) => n + 1);
      setMore(false);
      textRef.current?.focus();
    });
  }

  return (
    <form className="diary-form" onSubmit={onSubmit} aria-label="רישום ביומן" noValidate>
      <div className="field diary-text">
        <label htmlFor="diary-text">מה לרשום?</label>
        <input
          ref={textRef}
          id="diary-text"
          className="input"
          value={values.text}
          onChange={set("text")}
          maxLength={MAX_ENTRY}
          autoComplete="off"
          aria-describedby={error ? "diary-error" : undefined}
        />
      </div>
      <button type="submit" className="btn btn-primary" disabled={saving}>
        <Glass kind="action" />
        {saving ? "שומר…" : "הוספה"}
      </button>
      <button type="button" className="diary-more" aria-expanded={more} aria-controls="diary-details" onClick={() => setMore((m) => !m)}>
        {more ? "פחות פרטים" : "עוד פרטים"}
        <Icon name="chevron" />
      </button>
      <div id="diary-details" className="diary-details" hidden={!more}>
        <div className="field">
          <label htmlFor="diary-kind">סוג</label>
          <select id="diary-kind" className="select" value={values.kind} onChange={set("kind")}>
            {ENTRY_KINDS.map((k) => (
              <option key={k} value={k}>
                {ENTRY_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="diary-date">{values.kind === "task" ? "תאריך (לא חובה)" : "תאריך"}</label>
          <DateInput key={saved} id="diary-date" min={today} onValueChange={(date) => setValues((v) => ({ ...v, date }))} />
        </div>
        <div className="field">
          <label htmlFor="diary-time">שעה (לא חובה)</label>
          <TimeInput key={saved} id="diary-time" onValueChange={(time) => setValues((v) => ({ ...v, time }))} />
        </div>
        <div className="field">
          <label htmlFor="diary-assignee">למי</label>
          <select id="diary-assignee" className="select" value={values.assignee} onChange={set("assignee")}>
            <option value="">לי וטל</option>
            {ASSIGNEES.map((a) => (
              <option key={a} value={a}>
                {ASSIGNEE_LABELS[a]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error ? (
        <p id="diary-error" className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
