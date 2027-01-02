"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Glass } from "./Glass";
import {
  saveFault,
  saveNewApartment,
  savePrice,
  saveReminder,
  understandCommand,
  type SaveResult,
  type Understood,
} from "@/app/voice/actions";
import { TENANT_CATEGORIES } from "@/lib/tenant/categories";
import { MAX_DESCRIPTION_LENGTH } from "@/lib/tenant/limits";
import { formatShekels } from "@/lib/tickets/format";
import { ApartmentPicker } from "./ApartmentPicker";
import { DateInput } from "./DateInput";
import { Icon } from "./Icon";

/** The part of the browser's own speech recognition used here (free; not in TypeScript's DOM types). */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
  stop(): void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

type State =
  | { status: "idle"; message?: string }
  | { status: "listening" }
  | { status: "thinking" }
  | { status: "confirm"; understood: Understood; message?: string }
  | { status: "saving"; understood: Understood }
  | { status: "done"; message: string; href: string };

const TYPE_INSTEAD = "אפשר לכתוב כאן, או להקיש על המיקרופון שבמקלדת ולדבר.";
const TITLES: Record<Understood["command"], string> = {
  update_price: "עדכון מחיר",
  open_fault: "תקלה חדשה",
  add_apartment: "דירה חדשה",
  set_reminder: "תזכורת חדשה",
};
const SAVE_LABELS: Record<Understood["command"], string> = {
  update_price: "אישור ושמירת המחיר",
  open_fault: "אישור ופתיחת התקלה",
  add_apartment: "אישור והוספת הדירה",
  set_reminder: "אישור ושמירת התזכורת",
};

/** The phone's microphone: say (or type) one sentence, check what was understood, and save it with a tap. */
export function VoiceCommand() {
  const router = useRouter();
  const uid = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const recognition = useRef<Recognition | null>(null);
  const heard = useRef("");
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });

  useEffect(() => () => recognition.current?.abort(), []);

  async function understand(sentence: string) {
    setState({ status: "thinking" });
    try {
      const result = await understandCommand(sentence);
      setState(result.status === "ok" ? { status: "confirm", understood: result } : { status: "idle", message: result.message });
    } catch {
      setState({ status: "idle", message: "אין חיבור כרגע. נסו שוב." });
    }
  }

  function listen() {
    recognition.current?.abort();
    const w = window as unknown as SpeechWindow;
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Speech) return setState({ status: "idle", message: TYPE_INSTEAD });
    const r = new Speech();
    recognition.current = r;
    heard.current = "";
    setText("");
    let failed = false;
    r.lang = "he-IL";
    r.interimResults = true; // the words show while they are said
    r.onresult = (e) => {
      heard.current = Array.from(e.results, (alternatives) => alternatives[0].transcript).join(" ");
      setText(heard.current);
    };
    r.onerror = (e) => {
      if (recognition.current !== r) return;
      failed = true;
      setState({ status: "idle", message: e.error === "no-speech" ? "לא שמענו כלום. נסו שוב, או כתבו במקום." : `המיקרופון לא זמין כאן. ${TYPE_INSTEAD}` });
    };
    r.onend = () => {
      if (recognition.current !== r) return; // closed, or started again
      recognition.current = null;
      if (failed) return;
      if (heard.current.trim()) void understand(heard.current);
      else setState({ status: "idle", message: "לא שמענו כלום. נסו שוב, או כתבו במקום." });
    };
    setState({ status: "listening" });
    try {
      r.start();
    } catch {
      recognition.current = null;
      setState({ status: "idle", message: TYPE_INSTEAD });
    }
  }

  function open() {
    sheet.current?.showPopover();
    listen();
  }

  function onToggle(isOpen: boolean) {
    if (isOpen) return;
    const r = recognition.current;
    recognition.current = null;
    r?.abort();
    setText("");
    setState({ status: "idle" });
  }

  function submitText(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = recognition.current;
    recognition.current = null;
    r?.abort();
    void understand(text);
  }

  async function save(e: FormEvent<HTMLFormElement>, understood: Understood) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    setState({ status: "saving", understood });
    let result: SaveResult;
    try {
      if (understood.command === "update_price") {
        const from = understood.apartments.find((a) => a.id === value("propertyId"))?.rent ?? null;
        result = await savePrice({ propertyId: value("propertyId"), price: value("price"), from });
      } else if (understood.command === "open_fault") {
        result = await saveFault({ propertyId: value("propertyId"), category: value("category"), description: value("description") });
      } else if (understood.command === "add_apartment") {
        result = await saveNewApartment({ address: value("address"), city: value("city"), unit: value("unit"), rent: value("price") });
      } else {
        result = await saveReminder({ text: value("reminder"), dueDate: value("dueDate"), propertyId: value("propertyId") });
      }
    } catch {
      result = { status: "error", message: "אין חיבור כרגע. נסו שוב." };
    }
    if (result.status === "error") return setState({ status: "confirm", understood, message: result.message });
    setState({ status: "done", message: result.message, href: result.href });
    router.refresh();
  }

  return (
    <>
      {/* It floats over the cards: skipped by their glass, or its lime spreads into their corners as they pass under. */}
      <button type="button" data-glass-skip="" className="btn btn-primary voice-button" onClick={open} aria-haspopup="dialog">
        <Glass kind="action" />
        <Icon name="mic" />
        לדבר
      </button>
      <div
        ref={sheet}
        id="voice-sheet"
        popover="auto"
        className="sheet voice-sheet"
        role="dialog"
        aria-labelledby={`${uid}-title`}
        onToggle={(e) => onToggle(e.newState === "open")}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <h2 id={`${uid}-title`} className="sheet-title">
          {state.status === "confirm" || state.status === "saving" ? TITLES[state.understood.command] : "מה לעשות?"}
        </h2>

        <div role="status" className="voice-status">
          {state.status === "listening" ? <p>מקשיבים… אמרו משפט אחד.</p> : null}
          {state.status === "thinking" ? <p>מבינים מה אמרתם…</p> : null}
          {state.status === "idle" && state.message ? <p>{state.message}</p> : null}
          {state.status === "done" ? (
            <p>
              <span className="status status-closed">{state.message}</span>
            </p>
          ) : null}
        </div>

        {state.status === "confirm" || state.status === "saving" ? (
          <ConfirmForm
            understood={state.understood}
            said={text}
            busy={state.status === "saving"}
            message={state.status === "confirm" ? state.message : undefined}
            onSubmit={(e) => save(e, state.understood)}
          />
        ) : state.status === "done" ? (
          <Link className="btn btn-primary" href={state.href} onClick={() => sheet.current?.hidePopover()}>
            <Glass kind="action" />
            לצפייה
          </Link>
        ) : (
          <form className="stack" onSubmit={submitText}>
            <div className="field">
              <label htmlFor={`${uid}-text`}>המשפט שלכם</label>
              <textarea
                id={`${uid}-text`}
                className="textarea"
                rows={2}
                maxLength={300}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="המחיר בביאליק 103 עלה ל-5,500"
              />
              <span className="field-hint">מחיר, תקלה, דירה חדשה או תזכורת. שום דבר לא נשמר לפני שתאשרו.</span>
            </div>
            <button type="submit" className="btn btn-primary" disabled={state.status === "thinking" || !text.trim()}>
              <Glass kind="action" />
              המשך
            </button>
          </form>
        )}

        {state.status === "listening" ? null : (
          <button type="button" className="btn btn-secondary" onClick={listen} disabled={state.status === "thinking" || state.status === "saving"}>
            <Glass kind="soft" />
            <Icon name="mic" />
            {state.status === "done" ? "עוד פקודה" : "להקליט שוב"}
          </button>
        )}
        <button type="button" className="btn btn-secondary sheet-close" popoverTarget="voice-sheet" popoverTargetAction="hide">
          <Glass kind="soft" />
          סגירה
        </button>
      </div>
    </>
  );
}

function ConfirmForm({
  understood,
  said,
  busy,
  message,
  onSubmit,
}: {
  understood: Understood;
  said: string;
  busy: boolean;
  message?: string;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const uid = useId();
  const { command, fields, apartments } = understood;
  const matches = fields.propertyIds;
  const [propertyId, setPropertyId] = useState(matches.length === 1 ? matches[0] : "");
  const chosen = apartments.find((a) => a.id === propertyId);
  // The apartments that fit what was said come first; the rest stay reachable when the name was misheard.
  const sorted = [...apartments].sort((a, b) => Number(matches.includes(b.id)) - Number(matches.includes(a.id)));

  const input = (name: string, label: string, value: string | number | null, more: React.ComponentProps<"input"> = {}) => (
    <div className="field">
      <label htmlFor={`${uid}-${name}`}>{label}</label>
      <input id={`${uid}-${name}`} name={name} className="input" defaultValue={value ?? ""} maxLength={120} {...more} />
    </div>
  );
  const apartmentPicker = (none?: string) => (
    <div className="field">
      <label htmlFor={`${uid}-propertyId`}>דירה</label>
      <ApartmentPicker id={`${uid}-propertyId`} name="propertyId" apartments={sorted} value={propertyId} onChange={setPropertyId} first={none ? { value: "", label: none } : undefined} />
      {matches.length > 1 && !propertyId ? <span className="field-hint">יש {matches.length} דירות מתאימות. בחרו אחת.</span> : null}
    </div>
  );

  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      <p className="muted voice-said">{`"${said.trim()}"`}</p>
      {command === "update_price" ? (
        <>
          {apartmentPicker()}
          {input("price", chosen && !chosen.rented ? "מחיר מבוקש חדש (₪ לחודש)" : "שכר דירה חדש (₪ לחודש)", fields.price, { inputMode: "decimal" })}
          {chosen ? (
            <p className="muted voice-said">
              {chosen.rent === null ? "עד עכשיו לא היה מחיר." : <>המחיר היום: <span className="ltr">{formatShekels(chosen.rent)}</span>.</>}{" "}
              {chosen.rented ? "השינוי ייכנס לשכר הדירה של החוזה הפעיל." : "הדירה פנויה, זה המחיר המבוקש."}
            </p>
          ) : null}
        </>
      ) : null}
      {command === "open_fault" ? (
        <>
          {apartmentPicker()}
          <div className="field">
            <label htmlFor={`${uid}-category`}>סוג התקלה</label>
            <select id={`${uid}-category`} name="category" className="select" defaultValue={fields.category ?? ""}>
              <option value="">בחרו סוג</option>
              {TENANT_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-description`}>מה קרה</label>
            <textarea id={`${uid}-description`} name="description" className="textarea" rows={2} maxLength={MAX_DESCRIPTION_LENGTH} defaultValue={fields.description ?? ""} />
          </div>
        </>
      ) : null}
      {command === "add_apartment" ? (
        <>
          {input("address", "רחוב ומספר בית", fields.address)}
          {input("city", "עיר", fields.city)}
          {input("unit", "מספר דירה", fields.unit)}
          {input("price", "מחיר מבוקש (₪ לחודש)", fields.price, { inputMode: "decimal" })}
        </>
      ) : null}
      {command === "set_reminder" ? (
        <>
          {input("reminder", "מה להזכיר", fields.reminderText, { maxLength: 300 })}
          <div className="field">
            <label htmlFor={`${uid}-dueDate`}>לתאריך</label>
            <DateInput id={`${uid}-dueDate`} name="dueDate" defaultValue={fields.dueDate ?? ""} />
          </div>
          {apartmentPicker("בלי דירה")}
        </>
      ) : null}
      {message ? (
        <p className="notice notice-error" role="alert">
          {message}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Glass kind="action" />
        {SAVE_LABELS[command]}
      </button>
    </form>
  );
}
