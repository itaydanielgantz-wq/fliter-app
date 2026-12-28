"use client";

import { useId, useState } from "react";
import { Glass } from "./Glass";
import { waLink } from "@/lib/whatsapp/link";

type Props = {
  /** Who the message goes to, shown on the button: "שלח בוואטסאפ ל<name>". */
  name: string;
  phone: string | null | undefined;
  /** The prefilled message (from lib/messages/templates). Li can edit it before opening. */
  message: string;
  /**
   * Called with the final text when the link is opened, e.g. a server action that writes a ticket_event.
   * Not awaited: the link opens in the same click, so the browser does not treat it as a popup.
   */
  onSend?: (text: string) => unknown;
  label?: string;
};

/**
 * An editable message plus a wa.me link. Nothing is sent from the app: the link opens WhatsApp on
 * Li's or Tal's own device. With an empty or invalid phone the button is disabled with "חסר טלפון".
 */
export function SendWhatsApp({ name, phone, message, onSend, label = "נוסח ההודעה" }: Props) {
  const id = useId();
  const [text, setText] = useState(message);
  const link = waLink(phone ?? "", text);
  const buttonText = `שלח בוואטסאפ ל${name}`;

  return (
    <div className="stack" style={{ gap: "var(--space-3)" }}>
      <div className="field" style={{ marginBlockEnd: 0 }}>
        <label htmlFor={`${id}-text`}>{label}</label>
        <textarea id={`${id}-text`} className="textarea" value={text} onChange={(e) => setText(e.target.value)} rows={6} />
      </div>
      <div className="btn-row" style={{ alignItems: "center" }}>
        {link ? (
          <>
            <a
              className="btn btn-whatsapp"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void Promise.resolve()
                  .then(() => onSend?.(text))
                  .catch(() => {
                    // Logging failed; the message itself still opens in WhatsApp.
                  });
              }}
            >
              <Glass kind="action" />
              {buttonText}
            </a>
            <span className="muted">נפתח בוואטסאפ</span>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-whatsapp" disabled>
              <Glass kind="action" />
              {buttonText}
            </button>
            <span className="field-error">חסר טלפון</span>
          </>
        )}
      </div>
    </div>
  );
}
