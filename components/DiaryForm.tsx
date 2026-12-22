"use client";

import { useRef, useState, useTransition } from "react";
import { addEntry } from "@/app/diary/actions";
import { ASSIGNEE_LABELS, ASSIGNEES, ENTRY_KIND_LABELS, ENTRY_KINDS, MAX_ENTRY, type EntryInput } from "@/lib/diary/entries";

const EMPTY: EntryInput = { text: "", kind: "task", date: "", time: "", assignee: "" };

/** One line for a new task, meeting or conference. Only the text is a must (and a date, for a meeting or a conference). */
export function DiaryForm({ today }: { today: string }) {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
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
        <input id="diary-date" className="input" type="date" min={today} value={values.date} onChange={set("date")} />
      </div>
      <div className="field">
        <label htmlFor="diary-time">שעה (לא חובה)</label>
        <input id="diary-time" className="input" type="time" value={values.time} onChange={set("time")} />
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
      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? "שומר…" : "הוספה"}
      </button>
      {error ? (
        <p id="diary-error" className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
