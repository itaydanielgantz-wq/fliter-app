"use client";

import { Glass } from "./Glass";
import { logMessage } from "@/app/tickets/[id]/actions";

/** One tap from the dashboard to the approval message, ready in WhatsApp. It is then logged on the fault's timeline. */
export function OwnerMessage({ ticketId, name, href }: { ticketId: string; name: string; href: string }) {
  return (
    <a
      className="btn btn-primary btn-sm"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`הודעה לבעל הדירה ${name}, נפתח בוואטסאפ`}
      onClick={() => {
        // Not awaited: the message opens even when the line could not be saved.
        void logMessage(ticketId, "owner").catch(() => undefined);
      }}
    >
      <Glass kind="action" />
      הודעה לבעלים
    </a>
  );
}
