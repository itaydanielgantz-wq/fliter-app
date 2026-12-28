"use client";

import { Glass } from "./Glass";
import { markRenewalAsked } from "@/app/properties/[id]/renewal-actions";

/** One tap from the dashboard to the renewal message, ready in WhatsApp. The lease is then marked as asked. */
export function RenewalMessage({ leaseId, name, href }: { leaseId: string; name: string; href: string }) {
  return (
    <a
      className="btn btn-primary btn-sm"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`הודעה לדייר ${name}, נפתח בוואטסאפ`}
      onClick={() => {
        // Not awaited: the message opens even when the mark could not be saved.
        void markRenewalAsked(leaseId).catch(() => undefined);
      }}
    >
      <Glass kind="action" />
      הודעה לדייר
    </a>
  );
}
