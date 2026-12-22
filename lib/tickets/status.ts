// Fault (ticket) statuses and their Hebrew labels. The class `status status-<value>` colors them (DESIGN.md).
export const TICKET_STATUSES = ["new", "awaiting_owner", "with_vendor", "scheduled", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: "חדשה",
  awaiting_owner: "ממתין לאישור בעלים",
  with_vendor: "אצל ספק",
  scheduled: "נקבע מועד",
  closed: "סגורה",
};

/** What the tenant sees: that the owner has to approve a cost is not theirs to know. */
export function tenantStatus(status: TicketStatus): { label: string; className: string } {
  if (status === "awaiting_owner") return { label: "בטיפול", className: "status-with_vendor" };
  return { label: TICKET_STATUS_LABELS[status], className: `status-${status}` };
}

export function isTicketStatus(v: unknown): v is TicketStatus {
  return typeof v === "string" && (TICKET_STATUSES as readonly string[]).includes(v);
}
