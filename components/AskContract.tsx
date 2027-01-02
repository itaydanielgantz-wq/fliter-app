"use client";

import Link from "next/link";
import { useId, useState, useTransition, type FormEvent } from "react";
import { Glass } from "./Glass";
import { askAboutContract, type ContractFile } from "@/app/ask/actions";
import type { ContractAnswer } from "@/lib/ai/contract-qa";
import type { ApartmentOption } from "@/lib/properties/apartment-options";
import { ApartmentPicker } from "./ApartmentPicker";

type Props = { propertyId: string; apartments?: never } | { propertyId?: never; apartments: ApartmentOption[] };

type SavedData = { answer: string; facts: string[]; propertyId: string };

const LEGAL_LINE = "התשובה עוזרת למצוא מידע ואינה ייעוץ משפטי";

/**
 * A question about the contract. What is saved in the system is answered from there, with the saved lines it rests on;
 * anything else is answered only from the contract, with cited text and its page (or "לא מצאתי את זה בחוזה").
 * On the apartment card it gets `propertyId`; at /ask it gets `apartments` and shows a picker. Works at 375px.
 */
export function AskContract(props: Props) {
  const id = useId();
  const [selected, setSelected] = useState(props.propertyId ?? "");
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ value: ContractAnswer } | { files: ContractFile[] } | { uploadFor: string } | SavedData | null>(null);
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
        else if (state.status === "unreadable") setResult({ files: state.files });
        else if (state.status === "noContract") setResult({ uploadFor: propertyId });
        else if (state.status === "fromData") setResult({ answer: state.answer, facts: state.facts, propertyId });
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
            <ApartmentPicker
              id={`${id}-apartment`}
              apartments={props.apartments}
              value={selected}
              onChange={(next) => {
                setSelected(next);
                setResult(null);
              }}
            />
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
            <Glass kind="action" />
            {pending ? "מחפש…" : "שאל"}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="stack">
        {pending && (
          <p className="muted" role="status">
            מחפש…
          </p>
        )}
        {result &&
          ("facts" in result ? (
            <FromData data={result} cardLink={Boolean(props.apartments)} />
          ) : "files" in result ? (
            <PhotoOnly files={result.files} />
          ) : "uploadFor" in result ? (
            <NoContract propertyId={result.uploadFor} />
          ) : (
            <Answer result={result.value} />
          ))}
      </div>

      <p className="muted" style={{ margin: 0 }}>
        {LEGAL_LINE}
      </p>
    </div>
  );
}

/** The answer was in the system, so the contract was not opened. */
function FromData({ data, cardLink }: { data: SavedData; cardLink: boolean }) {
  return (
    <div className="stack" data-testid="ask-answer">
      <p style={{ margin: 0 }}>
        <strong>{data.answer}</strong>
      </p>
      <blockquote className="quote">
        {data.facts.map((f) => (
          <span key={f} style={{ display: "block" }}>
            {f}
          </span>
        ))}
      </blockquote>
      <div className="btn-row" style={{ alignItems: "center" }}>
        <span className="muted">מקור: הנתונים ששמורים במערכת</span>
        {cardLink && (
          <Link className="btn btn-secondary" href={`/properties/${data.propertyId}`}>
            <Glass kind="soft" />
            לכרטיס הדירה
          </Link>
        )}
      </div>
    </div>
  );
}

/** No contract was uploaded for this apartment, so there was nothing to search. */
function NoContract({ propertyId }: { propertyId: string }) {
  return (
    <div className="notice notice-warning stack" data-testid="ask-answer">
      <p style={{ margin: 0 }}>הפרט הזה לא רשום במערכת. לדירה הזו עוד לא הועלה חוזה, ולכן אין איפה לחפש.</p>
      <div className="btn-row">
        <Link className="btn btn-primary" href={`/contracts/new?property=${propertyId}`}>
          <Glass kind="action" />
          העלאת חוזה
        </Link>
      </div>
    </div>
  );
}

/** The lease's contract is only a photo: it can be opened, not searched. */
function PhotoOnly({ files }: { files: ContractFile[] }) {
  return (
    <div className="notice notice-warning stack" data-testid="ask-answer">
      <p style={{ margin: 0 }}>הפרט הזה לא רשום במערכת. החוזה שמור כתמונה ולכן אי אפשר לחפש בו. פתחו את החוזה</p>
      <div className="btn-row">
        {files.map((f) => (
          <a
            key={f.docId}
            className="btn btn-secondary"
            href={`/api/contract-file/${f.docId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Glass kind="soft" />
            {files.length > 1 ? `פתח חוזה (${f.title})` : "פתח חוזה"}
          </a>
        ))}
      </div>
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
              {c.page === null ? null : <span className="muted">עמוד {c.page}</span>}
              <a
                className="btn btn-secondary"
                href={`/api/contract-file/${c.docId}${c.page === null ? "" : `?page=${c.page}`}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Glass kind="soft" />
                פתח חוזה
              </a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
