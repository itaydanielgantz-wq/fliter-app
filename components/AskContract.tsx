"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { askAboutContract } from "@/app/ask/actions";
import type { ContractAnswer } from "@/lib/ai/contract-qa";

type Apartment = { id: string; label: string };
type Props = { propertyId: string; apartments?: never } | { propertyId?: never; apartments: Apartment[] };

const LEGAL_LINE = "התשובה עוזרת למצוא מידע ואינה ייעוץ משפטי";

/**
 * A question about the contract, answered only with cited text and its page (or "לא מצאתי את זה בחוזה").
 * On the apartment card it gets `propertyId`; at /ask it gets `apartments` and shows a picker. Works at 375px.
 */
export function AskContract(props: Props) {
  const id = useId();
  const [selected, setSelected] = useState(props.propertyId ?? "");
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ value: ContractAnswer } | null>(null);
  const [pending, startTransition] = useTransition();
  const propertyId = props.propertyId ?? selected;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!propertyId) return setError("בחרו דירה.");
    if (question.trim().length < 2) return setError("כתבו שאלה.");
    setError(null);
    setResult(null);
    startTransition(async () => {
      try {
        const state = await askAboutContract(propertyId, question);
        if (state.status === "invalid") setError(state.message);
        else setResult({ value: state.result });
      } catch {
        setResult({ value: null });
      }
    });
  }

  return (
    <div className="stack">
      <form className="stack" onSubmit={submit} aria-label="שאלה על החוזה">
        {props.apartments && (
          <div className="field">
            <label htmlFor={`${id}-apartment`}>דירה</label>
            <select
              id={`${id}-apartment`}
              className="select"
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value);
                setResult(null);
              }}
            >
              <option value="">בחרו דירה</option>
              {props.apartments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor={`${id}-question`}>השאלה</label>
          <textarea
            id={`${id}-question`}
            className="textarea"
            rows={3}
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="למשל: כמה שכר הדירה? מתי צריך להודיע על אופציה?"
          />
          {error && <p className="field-error">{error}</p>}
        </div>
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? "מחפש בחוזה…" : "שאל"}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="stack">
        {pending && (
          <p className="muted" role="status">
            מחפש בחוזה…
          </p>
        )}
        {result && <Answer result={result.value} />}
      </div>

      <p className="muted" style={{ margin: 0 }}>
        {LEGAL_LINE}
      </p>
    </div>
  );
}

function Answer({ result }: { result: ContractAnswer }) {
  if (result === null) {
    return (
      <p className="notice notice-error" role="alert" data-testid="ask-answer">
        לא הצלחתי לענות כרגע
      </p>
    );
  }
  if ("notFound" in result) {
    return (
      <p className="notice notice-warning" data-testid="ask-answer">
        לא מצאתי את זה בחוזה
      </p>
    );
  }
  return (
    <div className="stack" data-testid="ask-answer">
      <p style={{ margin: 0 }}>
        <strong>{result.answer}</strong>
      </p>
      <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {result.citations.map((c, i) => (
          <li key={`${c.docId}-${c.page}-${i}`} className="stack" style={{ gap: "var(--space-2)" }}>
            <blockquote className="quote">{c.quote}</blockquote>
            <div className="btn-row" style={{ alignItems: "center" }}>
              <span className="muted">עמוד {c.page}</span>
              <a
                className="btn btn-secondary"
                href={`/api/contract-file/${c.docId}?page=${c.page}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                פתח חוזה
              </a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
